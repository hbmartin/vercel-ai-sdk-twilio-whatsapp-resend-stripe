import "server-only";

import { AuthError } from "next-auth";
import { z } from "zod";
import { getAuthLockoutService } from "@/app/composition/auth-lockout";
import { createLogger } from "@/modules/kernel/observability";
import { getPendingTotpState } from "./totp";

const logger = createLogger("auth.verify-totp-status");

interface TotpLockoutContext {
	ipAddress?: string;
}

interface TotpLockoutStatusResult {
	status: "failed" | "locked_out" | "ready";
	retryAfterSeconds?: number;
}

export type TotpPrecheckResult =
	| { status: "failed" }
	| { status: "locked_out"; retryAfterSeconds: number }
	| { status: "ready" };

export type TotpErrorStatus =
	| { status: "invalid_data" }
	| { status: "failed" }
	| { status: "locked_out"; retryAfterSeconds: number };

async function checkTotpLockout(
	context: TotpLockoutContext,
): Promise<TotpLockoutStatusResult> {
	const pending = await getPendingTotpState();
	if (!pending) {
		return { status: "failed" };
	}

	const lockoutStatus = await getAuthLockoutService().getTotpLockoutStatus({
		userId: pending.userId,
		ipAddress: context.ipAddress,
	});
	if (lockoutStatus.state === "locked") {
		return {
			status: "locked_out",
			retryAfterSeconds: lockoutStatus.retryAfterSeconds,
		};
	}

	return { status: "ready" };
}

export async function getTotpPrecheckResult(
	context: TotpLockoutContext = {},
): Promise<TotpPrecheckResult> {
	const status = await checkTotpLockout(context);
	if (status.status === "locked_out") {
		return {
			status: "locked_out",
			retryAfterSeconds: status.retryAfterSeconds ?? 1,
		};
	}
	if (status.status === "failed") {
		return { status: "failed" };
	}
	return { status: "ready" };
}

export async function mapTotpErrorToStatus(
	error: unknown,
	context: TotpLockoutContext = {},
): Promise<TotpErrorStatus | null> {
	if (error instanceof z.ZodError) {
		return { status: "invalid_data" };
	}
	if (!(error instanceof AuthError)) {
		return null;
	}

	try {
		const result = await checkTotpLockout(context);
		if (result.status === "locked_out") {
			return {
				status: "locked_out",
				retryAfterSeconds: result.retryAfterSeconds ?? 1,
			};
		}
	} catch (mappingError) {
		logger.warn({
			event: "totp_error_mapping_failed",
			error:
				mappingError instanceof Error
					? mappingError.message
					: String(mappingError),
		});
	}
	return { status: "failed" };
}
