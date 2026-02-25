import "server-only";

import { randomBytes } from "node:crypto";
import { z } from "zod";
import { getEmailGateway } from "@/app/composition/email";
import { getUserUseCases } from "@/app/composition/users";
import { TotpEnrollmentEmailTemplate } from "@/modules/email/templates/totp-enrollment-email-template";
import { type NormalizedEmail, normalizedEmailSchema } from "@/modules/kernel";
import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { getAppUrl } from "@/modules/kernel/config/app-url";
import { asUserId } from "@/modules/kernel/domain";
import { createCacheGateway } from "@/modules/kernel/infrastructure/cache";
import { createLogger } from "@/modules/kernel/observability";
import {
	buildTotpUri,
	createTotpSecret,
	validateTotpToken,
} from "@/modules/users/infrastructure/totp/totp-authenticator";
import { getDefaultClock } from "./clock";

const logger = createLogger("composition.totp-auth");

const pendingSchema = z.object({
	userId: z.string().min(1),
	email: normalizedEmailSchema,
});
const enrollmentSchema = z.object({
	userId: z.string().min(1),
	email: normalizedEmailSchema,
	secret: z.string().min(1),
});
const enrollmentUserTokenSchema = z.object({ token: z.string().min(1) });

const pendingPolicy: CachePolicy<
	{ token: string },
	{ userId: string; email: NormalizedEmail }
> = {
	name: "auth.totp.pending",
	ttlSeconds: 600,
	buildKey: ({ token }) => `auth:totp:pending:${token}`,
	schema: pendingSchema,
};

const enrollmentPolicy: CachePolicy<
	{ token: string },
	{ userId: string; email: NormalizedEmail; secret: string }
> = {
	name: "auth.totp.enrollment",
	ttlSeconds: 1800,
	buildKey: ({ token }) => `auth:totp:enrollment:${token}`,
	schema: enrollmentSchema,
};

const enrollmentUserPolicy: CachePolicy<{ userId: string }, { token: string }> =
	{
		name: "auth.totp.enrollment.user",
		ttlSeconds: 1800,
		buildKey: ({ userId }) => `auth:totp:enrollment:user:${userId}`,
		schema: enrollmentUserTokenSchema,
	};

export type FinalizeEnrollmentResult =
	| { success: true }
	| {
			success: false;
			reason:
				| "enrollment_not_found"
				| "auth_failed"
				| "totp_invalid"
				| "update_failed";
	  };

export interface TotpAuthService {
	createPendingToken(params: {
		userId: string;
		email: NormalizedEmail;
	}): Promise<string>;
	getPending(params: {
		token: string;
	}): Promise<{ userId: string; email: NormalizedEmail } | null>;
	clearPending(params: { token: string }): Promise<void>;
	hasActiveEnrollmentLink(params: { userId: string }): Promise<boolean>;
	issueEnrollmentLink(params: {
		userId: string;
		email: NormalizedEmail;
	}): Promise<void>;
	getEnrollmentState(
		token: string,
	): Promise<{ userId: string; email: NormalizedEmail; secret: string } | null>;
	finalizeEnrollment(params: {
		token: string;
		password: string;
		totpCode: string;
	}): Promise<FinalizeEnrollmentResult>;
	buildTotpUri(params: { email: NormalizedEmail; secret: string }): string;
}

interface CreateTotpAuthServiceDependencies {
	clock: Clock;
}

interface TotpAuthCoreDependencies {
	clock: Clock;
	cacheGateway: ReturnType<typeof createCacheGateway>;
	userUseCases: ReturnType<typeof getUserUseCases>;
}

async function sendEnrollmentLink(
	deps: TotpAuthCoreDependencies,
	params: { userId: string; email: NormalizedEmail },
): Promise<void> {
	const token = randomBytes(24).toString("hex");
	const secret = createTotpSecret();

	const existing = await deps.cacheGateway.get(enrollmentUserPolicy, {
		userId: params.userId,
	});
	if (existing) {
		await deps.cacheGateway.delete(enrollmentPolicy, {
			token: existing.token,
		});
	}

	await Promise.all([
		deps.cacheGateway.set(enrollmentPolicy, { token }, { ...params, secret }),
		deps.cacheGateway.set(
			enrollmentUserPolicy,
			{ userId: params.userId },
			{ token },
		),
	]);

	const emailGateway = getEmailGateway();
	await emailGateway.sendEmail({
		to: params.email,
		subject: "Set up your authenticator app",
		react: TotpEnrollmentEmailTemplate({
			enrollmentUrl: `${getAppUrl()}/totp/enroll/${token}`,
		}),
	});

	logger.info({ event: "auth.totp.enrollment_link_sent", details: params });
}

async function completeEnrollment(
	deps: TotpAuthCoreDependencies,
	params: { token: string; password: string; totpCode: string },
): Promise<FinalizeEnrollmentResult> {
	const state = await deps.cacheGateway.get(enrollmentPolicy, {
		token: params.token,
	});
	if (!state) {
		return { success: false, reason: "enrollment_not_found" };
	}

	const currentEnrollment = await deps.cacheGateway.get(enrollmentUserPolicy, {
		userId: state.userId,
	});
	if (!currentEnrollment || currentEnrollment.token !== params.token) {
		logger.warn({
			event: "auth.totp.stale_token_used",
			details: { userId: state.userId },
		});
		return { success: false, reason: "enrollment_not_found" };
	}

	const authenticated = await deps.userUseCases.authenticateSession({
		email: state.email,
		password: params.password,
	});
	if (!authenticated || authenticated.id !== state.userId) {
		return { success: false, reason: "auth_failed" };
	}
	if (!validateTotpToken({ secret: state.secret, token: params.totpCode })) {
		return { success: false, reason: "totp_invalid" };
	}

	const updated = await deps.userUseCases.setUserTotp({
		userId: asUserId(state.userId),
		secret: state.secret,
	});
	if (!updated) {
		return { success: false, reason: "update_failed" };
	}

	await Promise.all([
		deps.cacheGateway.delete(enrollmentPolicy, { token: params.token }),
		deps.cacheGateway.delete(enrollmentUserPolicy, { userId: state.userId }),
	]);
	return { success: true };
}

function createTotpAuthService(
	dependencies: CreateTotpAuthServiceDependencies,
): TotpAuthService {
	const core: TotpAuthCoreDependencies = {
		clock: dependencies.clock,
		cacheGateway: createCacheGateway(),
		userUseCases: getUserUseCases(),
	};

	return {
		async createPendingToken(params) {
			const token = randomBytes(24).toString("hex");
			await core.cacheGateway.set(pendingPolicy, { token }, params);
			return token;
		},
		getPending(params) {
			return core.cacheGateway.get(pendingPolicy, {
				token: params.token,
			});
		},
		async clearPending(params) {
			await core.cacheGateway.delete(pendingPolicy, {
				token: params.token,
			});
		},
		hasActiveEnrollmentLink(params) {
			return core.cacheGateway
				.get(enrollmentUserPolicy, params)
				.then((value) => value !== null);
		},
		issueEnrollmentLink(params) {
			return sendEnrollmentLink(core, params);
		},
		getEnrollmentState(token) {
			return core.cacheGateway.get(enrollmentPolicy, { token });
		},
		finalizeEnrollment(params) {
			return completeEnrollment(core, params);
		},
		buildTotpUri,
	};
}

let cached: TotpAuthService | undefined;

export function getTotpAuthService(): TotpAuthService {
	if (!cached) {
		cached = createTotpAuthService({ clock: getDefaultClock() });
	}
	return cached;
}

export function resetTotpAuthService(): void {
	cached = undefined;
}
