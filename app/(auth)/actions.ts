"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAuthLockoutService } from "@/app/composition/auth-lockout";
import { getUserUseCases } from "@/app/composition/users";
import { normalizedEmailSchema } from "@/modules/kernel";
import { createLogger } from "@/modules/kernel/observability";
import { getClientIpFromHeaders } from "@/modules/kernel/transport/client-ip";
import { signIn } from "./auth";
import {
	createPendingTotpState,
	hasActiveTotpEnrollmentLink,
	issueEnrollmentLink,
	totpCodeSchema,
} from "./totp";
import {
	getTotpPrecheckResult,
	mapTotpErrorToStatus,
} from "./verify-totp-status";

const logger = createLogger("auth.actions");

const authFormSchema = z.object({
	email: normalizedEmailSchema,
	password: z.string().min(6),
});

const totpSchema = z.object({
	totpCode: totpCodeSchema,
});

export interface LoginActionState {
	status:
		| "idle"
		| "success"
		| "failed"
		| "invalid_data"
		| "totp_required"
		| "enrollment_required"
		| "locked_out";
	retryAfterSeconds?: number;
}

async function resolveClientIpAddress(): Promise<string | undefined> {
	const requestHeaders = await headers();
	const ipAddress = getClientIpFromHeaders(requestHeaders);
	if (!ipAddress) {
		logger.warn({
			event: "auth.actions.ip_unavailable",
		});
	}
	return ipAddress;
}

export async function login(
	_: LoginActionState,
	formData: FormData,
): Promise<LoginActionState> {
	try {
		const userUseCases = getUserUseCases();
		const lockoutService = getAuthLockoutService();
		const validatedData = authFormSchema.parse({
			email: formData.get("email"),
			password: formData.get("password"),
		});
		const ipAddress = await resolveClientIpAddress();

		const lockoutStatus = await lockoutService.getPasswordLockoutStatus({
			email: validatedData.email,
			ipAddress,
		});
		if (lockoutStatus.state === "locked") {
			logger.warn({
				event: "auth.actions.login.lockout_active",
				details: {
					email: validatedData.email,
					retryAfterSeconds: lockoutStatus.retryAfterSeconds,
				},
			});
			return {
				status: "locked_out",
				retryAfterSeconds: lockoutStatus.retryAfterSeconds,
			};
		}

		const authUser = await userUseCases.authenticateSession({
			email: validatedData.email,
			password: validatedData.password,
		});

		if (!authUser) {
			const failedStatus = await lockoutService.registerPasswordFailure({
				email: validatedData.email,
				ipAddress,
			});
			if (failedStatus.state === "locked") {
				return {
					status: "locked_out",
					retryAfterSeconds: failedStatus.retryAfterSeconds,
				};
			}
			return {
				status: "failed",
			};
		}

		await lockoutService.clearPasswordFailures({
			email: validatedData.email,
			ipAddress,
		});

		if (!(authUser.isTotpEnabled && authUser.totpSecretEncrypted)) {
			const hasActiveEnrollment = await hasActiveTotpEnrollmentLink({
				userId: authUser.id,
			});
			if (!hasActiveEnrollment) {
				await issueEnrollmentLink({
					userId: authUser.id,
					email: validatedData.email,
				});
			}
			return { status: "enrollment_required" };
		}

		await createPendingTotpState({
			userId: authUser.id,
			email: validatedData.email,
		});
		return { status: "totp_required" };
	} catch (error) {
		if (error instanceof z.ZodError) {
			logger.info({
				event: "auth.actions.login.validation_failed",
				details: { errors: error.flatten().fieldErrors },
			});
			return { status: "invalid_data" };
		}

		throw error;
	}
}

function resolveSafeRedirectTarget(formData: FormData): string {
	const raw = formData.get("redirectUrl");
	if (typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//")) {
		return raw;
	}
	return "/admin";
}

export async function verifyTotp(
	_: LoginActionState,
	formData: FormData,
): Promise<LoginActionState> {
	let ipAddress: string | undefined;
	// Resolved before try-catch so it's available for the post-success redirect.
	const redirectTarget = resolveSafeRedirectTarget(formData);
	try {
		const validated = totpSchema.parse({
			totpCode: formData.get("totpCode"),
		});
		ipAddress = await resolveClientIpAddress();
		const precheck = await getTotpPrecheckResult({ ipAddress });
		if (precheck.status !== "ready") {
			if (precheck.status === "locked_out") {
				return {
					status: "locked_out",
					retryAfterSeconds: precheck.retryAfterSeconds,
				};
			}
			return { status: precheck.status };
		}

		// Credentials provider in auth.ts reads pending TOTP state from cookies,
		// so this call only needs to send the user-entered TOTP code.
		await signIn("credentials", {
			totpCode: validated.totpCode,
			redirect: false,
		});
	} catch (error) {
		const status = await mapTotpErrorToStatus(error, { ipAddress });
		if (status) {
			if (status.status === "locked_out") {
				return {
					status: "locked_out",
					retryAfterSeconds: status.retryAfterSeconds,
				};
			}
			return { status: status.status };
		}
		throw error;
	}
	// signIn succeeded — redirect in the same response so the session cookie and
	// navigation are delivered atomically, avoiding a race where the middleware
	// sees the old (unauthenticated) state on the follow-up GET.
	redirect(redirectTarget);
}
