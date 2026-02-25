import "server-only";

import { createElement } from "react";
import type { EmailGateway } from "@/modules/email";
import { LockoutNotificationEmailTemplate } from "@/modules/email/templates/lockout-notification-email-template";
import type {
	AuthLockoutGateway,
	AuthLockoutGatewayStatus,
	AuthLockoutLockedBy,
} from "@/modules/kernel/application/ports/auth-lockout-gateway";
import { getAuthLockoutConfig } from "@/modules/kernel/config/auth-lockout";
import { createAuthLockoutGateway } from "@/modules/kernel/infrastructure/auth-lockout";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { NormalizedEmail } from "@/modules/kernel/validation/email";
import type { NotificationGateway } from "@/modules/notifications";
import { getEmailGateway } from "./email";
import { getNotificationGateway } from "./notifications";
import { createCachedFactory } from "./shared/singleton";

export type AuthLockoutStatus =
	| { state: "unlocked"; remainingAttempts: number }
	| { state: "locked"; retryAfterSeconds: number; remainingAttempts: 0 };

export interface AuthLockoutService {
	getPasswordLockoutStatus(params: {
		email: NormalizedEmail;
		ipAddress?: string;
	}): Promise<AuthLockoutStatus>;
	registerPasswordFailure(params: {
		email: NormalizedEmail;
		ipAddress?: string;
	}): Promise<AuthLockoutStatus>;
	clearPasswordFailures(params: {
		email: NormalizedEmail;
		ipAddress?: string;
	}): Promise<void>;
	getTotpLockoutStatus(params: {
		userId: string;
		ipAddress?: string;
	}): Promise<AuthLockoutStatus>;
	registerTotpFailure(params: {
		userId: string;
		ipAddress?: string;
		email?: NormalizedEmail;
	}): Promise<AuthLockoutStatus>;
	clearTotpFailures(params: {
		userId: string;
		ipAddress?: string;
	}): Promise<void>;
}

interface AuthLockoutDependencies {
	authLockoutGateway: AuthLockoutGateway;
	emailGateway: EmailGateway;
	notificationGateway: NotificationGateway;
	userExistsByEmail: (email: NormalizedEmail) => Promise<boolean>;
	logger: Logger;
}

export interface AuthLockoutOverrides {
	authLockoutGateway?: AuthLockoutGateway;
	emailGateway?: EmailGateway;
	notificationGateway?: NotificationGateway;
	userExistsByEmail?: (email: NormalizedEmail) => Promise<boolean>;
	logger?: Logger;
}

const lockoutConfig = getAuthLockoutConfig();

function toFailClosedStatus(): AuthLockoutStatus {
	return {
		state: "locked",
		remainingAttempts: 0,
		retryAfterSeconds: lockoutConfig.failClosedRetryAfterSeconds,
	};
}

function toServiceStatus(status: AuthLockoutGatewayStatus): AuthLockoutStatus {
	switch (status.state) {
		case "locked":
		case "justLocked":
			return {
				state: "locked",
				remainingAttempts: 0,
				retryAfterSeconds: Math.max(1, status.retryAfterSeconds),
			};
		case "unlocked":
			return {
				state: "unlocked",
				remainingAttempts: status.remainingAttempts,
			};
	}
}

function logIpUnavailable(
	dependencies: AuthLockoutDependencies,
	params: { ipAddress?: string; scope: "password" | "totp"; operation: string },
): void {
	if (params.ipAddress !== undefined) {
		return;
	}

	dependencies.logger.warn({
		event: "auth.lockout.ip_unavailable",
		details: {
			scope: params.scope,
			operation: params.operation,
		},
	});
}

interface ScopedLockoutParams {
	scope: "password" | "totp";
	userReference: string;
	ipAddress?: string;
	email?: NormalizedEmail;
}

function logOperationFailure(
	dependencies: AuthLockoutDependencies,
	params: { scope: "password" | "totp"; event: string; error: unknown },
): void {
	dependencies.logger.warn({
		event: params.event,
		error:
			params.error instanceof Error
				? params.error.message
				: String(params.error),
		details: { scope: params.scope },
	});
}

function createGetStatusHandler(
	dependencies: AuthLockoutDependencies,
): (params: ScopedLockoutParams) => Promise<AuthLockoutStatus> {
	return async (params) => {
		logIpUnavailable(dependencies, {
			scope: params.scope,
			ipAddress: params.ipAddress,
			operation: "get_status",
		});
		try {
			const status = await dependencies.authLockoutGateway.getStatus(params);
			return toServiceStatus(status);
		} catch (error) {
			logOperationFailure(dependencies, {
				scope: params.scope,
				event: "auth.lockout.get_status_failed",
				error,
			});
			return toFailClosedStatus();
		}
	};
}

function sendLockoutNotifications(
	dependencies: AuthLockoutDependencies,
	params: {
		scope: "password" | "totp";
		lockedBy: AuthLockoutLockedBy;
		email?: NormalizedEmail;
		ipAddress?: string;
		retryAfterSeconds: number;
	},
): void {
	const retryAfterMinutes = Math.ceil(params.retryAfterSeconds / 60);

	dependencies.notificationGateway
		.sendAdminAlert({
			title: `Auth lockout: ${params.scope}`,
			message: [
				`Scope: ${params.scope}`,
				`Locked by: ${params.lockedBy}`,
				params.email ? `Email: ${params.email}` : undefined,
				params.ipAddress ? `IP: ${params.ipAddress}` : undefined,
				`Retry after: ${retryAfterMinutes}m`,
			]
				.filter(Boolean)
				.join("\n"),
		})
		.catch((error) => {
			dependencies.logger.warn({
				event: "auth.lockout.admin_alert_failed",
				error: error instanceof Error ? error.message : String(error),
				details: { scope: params.scope },
			});
		});

	if (params.email) {
		const email = params.email;
		dependencies
			.userExistsByEmail(email)
			.then((exists) => {
				if (!exists) {
					dependencies.logger.info({
						event: "auth.lockout.notification_email_skipped",
						details: { scope: params.scope, reason: "user_not_found" },
					});
					return;
				}
				return dependencies.emailGateway.sendEmail({
					to: email,
					subject: "Security alert: account temporarily locked",
					react: createElement(LockoutNotificationEmailTemplate, {
						scope: params.scope,
						ipAddress: params.ipAddress,
						retryAfterMinutes,
					}),
				});
			})
			.catch((error) => {
				dependencies.logger.warn({
					event: "auth.lockout.notification_email_failed",
					error: error instanceof Error ? error.message : String(error),
					details: { scope: params.scope },
				});
			});
	}
}

function createRegisterFailureHandler(
	dependencies: AuthLockoutDependencies,
): (params: ScopedLockoutParams) => Promise<AuthLockoutStatus> {
	return async (params) => {
		logIpUnavailable(dependencies, {
			scope: params.scope,
			ipAddress: params.ipAddress,
			operation: "register_failure",
		});
		try {
			const status =
				await dependencies.authLockoutGateway.registerFailure(params);
			if (status.state === "justLocked") {
				dependencies.logger.warn({
					event: "auth.lockout.activated",
					details: {
						scope: params.scope,
						lockedBy: status.lockedBy,
						retryAfterSeconds: status.retryAfterSeconds,
					},
				});
				sendLockoutNotifications(dependencies, {
					scope: params.scope,
					lockedBy: status.lockedBy,
					email: params.email,
					ipAddress: params.ipAddress,
					retryAfterSeconds: status.retryAfterSeconds,
				});
			}
			return toServiceStatus(status);
		} catch (error) {
			logOperationFailure(dependencies, {
				scope: params.scope,
				event: "auth.lockout.register_failure_failed",
				error,
			});
			return toFailClosedStatus();
		}
	};
}

function createClearFailuresHandler(
	dependencies: AuthLockoutDependencies,
): (params: ScopedLockoutParams) => Promise<void> {
	return async (params) => {
		logIpUnavailable(dependencies, {
			scope: params.scope,
			ipAddress: params.ipAddress,
			operation: "clear_failures",
		});
		try {
			await dependencies.authLockoutGateway.clearFailures(params);
		} catch (error) {
			logOperationFailure(dependencies, {
				scope: params.scope,
				event: "auth.lockout.clear_failures_failed",
				error,
			});
		}
	};
}

function createAuthLockoutService(
	dependencies: AuthLockoutDependencies,
): AuthLockoutService {
	const getStatus = createGetStatusHandler(dependencies);
	const registerFailure = createRegisterFailureHandler(dependencies);
	const clearFailures = createClearFailuresHandler(dependencies);

	return {
		getPasswordLockoutStatus: (params) =>
			getStatus({
				scope: "password",
				userReference: params.email,
				ipAddress: params.ipAddress,
			}),
		registerPasswordFailure: (params) =>
			registerFailure({
				scope: "password",
				userReference: params.email,
				ipAddress: params.ipAddress,
				email: params.email,
			}),
		clearPasswordFailures: (params) =>
			clearFailures({
				scope: "password",
				userReference: params.email,
				ipAddress: params.ipAddress,
			}),
		getTotpLockoutStatus: (params) =>
			getStatus({
				scope: "totp",
				userReference: params.userId,
				ipAddress: params.ipAddress,
			}),
		registerTotpFailure: (params) =>
			registerFailure({
				scope: "totp",
				userReference: params.userId,
				ipAddress: params.ipAddress,
				email: params.email,
			}),
		clearTotpFailures: (params) =>
			clearFailures({
				scope: "totp",
				userReference: params.userId,
				ipAddress: params.ipAddress,
			}),
	};
}

async function defaultUserExistsByEmail(
	email: NormalizedEmail,
): Promise<boolean> {
	const { getUserUseCases } = await import("./users");
	const user = await getUserUseCases().getUserByEmail({ email });
	return user !== null;
}

function createAuthLockoutServiceWithDefaults(
	overrides: AuthLockoutOverrides = {},
): AuthLockoutService {
	return createAuthLockoutService({
		authLockoutGateway:
			overrides.authLockoutGateway ?? createAuthLockoutGateway(),
		emailGateway: overrides.emailGateway ?? getEmailGateway(),
		notificationGateway:
			overrides.notificationGateway ?? getNotificationGateway(),
		userExistsByEmail: overrides.userExistsByEmail ?? defaultUserExistsByEmail,
		logger: overrides.logger ?? createLogger("composition.auth-lockout"),
	});
}

export const getAuthLockoutService = createCachedFactory<
	AuthLockoutService,
	AuthLockoutOverrides
>(createAuthLockoutServiceWithDefaults);
