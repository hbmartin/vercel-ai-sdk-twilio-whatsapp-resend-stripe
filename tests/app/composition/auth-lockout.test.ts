import { describe, expect, it, vi } from "vitest";
import { getAuthLockoutService } from "@/app/composition/auth-lockout";
import type { EmailGateway } from "@/modules/email";
import type { AuthLockoutGateway } from "@/modules/kernel/application/ports/auth-lockout-gateway";
import type { Logger } from "@/modules/kernel/observability";
import type { NormalizedEmail } from "@/modules/kernel/validation/email";
import type { NotificationGateway } from "@/modules/notifications";

vi.mock("server-only", () => ({}));

function createAuthLockoutGateway(): AuthLockoutGateway {
	return {
		getStatus: vi.fn(),
		registerFailure: vi.fn(),
		clearFailures: vi.fn(),
	};
}

function createMockEmailGateway(): EmailGateway {
	return {
		sendEmail: vi.fn().mockResolvedValue({ id: "email-1" }),
	};
}

function createMockNotificationGateway(): NotificationGateway {
	return {
		sendAdminAlert: vi.fn().mockResolvedValue(undefined),
	};
}

function createLogger(): Logger {
	return {
		debug: vi.fn(),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	};
}

function createTestDeps() {
	return {
		authLockoutGateway: createAuthLockoutGateway(),
		emailGateway: createMockEmailGateway(),
		notificationGateway: createMockNotificationGateway(),
		userExistsByEmail: vi.fn().mockResolvedValue(true),
		logger: createLogger(),
	};
}

describe("app/composition/auth-lockout", () => {
	it("maps unlocked password status from the lockout gateway", async () => {
		const deps = createTestDeps();
		vi.mocked(deps.authLockoutGateway.getStatus).mockResolvedValue({
			state: "unlocked",
			remainingAttempts: 2,
		});
		const service = getAuthLockoutService(deps);

		const status = await service.getPasswordLockoutStatus({
			email: "user@example.com" as NormalizedEmail,
			ipAddress: "203.0.113.10",
		});

		expect(status).toEqual({
			state: "unlocked",
			remainingAttempts: 2,
		});
		expect(deps.authLockoutGateway.getStatus).toHaveBeenCalledWith({
			scope: "password",
			userReference: "user@example.com",
			ipAddress: "203.0.113.10",
		});
	});

	it("locks password auth and logs activation only when justLocked is true", async () => {
		const deps = createTestDeps();
		vi.mocked(deps.authLockoutGateway.registerFailure).mockResolvedValue({
			state: "justLocked",
			retryAfterSeconds: 900,
			lockedBy: "user",
		});
		const service = getAuthLockoutService(deps);

		const status = await service.registerPasswordFailure({
			email: "user@example.com" as NormalizedEmail,
			ipAddress: "203.0.113.10",
		});

		expect(status).toEqual({
			state: "locked",
			remainingAttempts: 0,
			retryAfterSeconds: 900,
		});
		expect(deps.logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "auth.lockout.activated",
			}),
		);
	});

	it("maps lockout status when ip axis is locked", async () => {
		const deps = createTestDeps();
		vi.mocked(deps.authLockoutGateway.getStatus).mockResolvedValue({
			state: "locked",
			retryAfterSeconds: 300,
			lockedBy: "ip",
		});
		const service = getAuthLockoutService(deps);

		const status = await service.getTotpLockoutStatus({
			userId: "user-1",
			ipAddress: "203.0.113.10",
		});

		expect(status).toEqual({
			state: "locked",
			remainingAttempts: 0,
			retryAfterSeconds: 300,
		});
	});

	it("returns fail-closed status when get status fails", async () => {
		const deps = createTestDeps();
		vi.mocked(deps.authLockoutGateway.getStatus).mockRejectedValue(
			new Error("redis down"),
		);
		const service = getAuthLockoutService(deps);

		const status = await service.getPasswordLockoutStatus({
			email: "user@example.com" as NormalizedEmail,
			ipAddress: "203.0.113.10",
		});

		expect(status).toEqual({
			state: "locked",
			remainingAttempts: 0,
			retryAfterSeconds: 60,
		});
	});

	it("logs ip_unavailable when password status is checked without an ip address", async () => {
		const deps = createTestDeps();
		vi.mocked(deps.authLockoutGateway.getStatus).mockResolvedValue({
			state: "unlocked",
			remainingAttempts: 2,
		});
		const service = getAuthLockoutService(deps);

		await service.getPasswordLockoutStatus({
			email: "user@example.com" as NormalizedEmail,
		});

		expect(deps.logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "auth.lockout.ip_unavailable",
				details: {
					scope: "password",
					operation: "get_status",
				},
			}),
		);
	});

	it("returns fail-closed status when register failure fails", async () => {
		const deps = createTestDeps();
		vi.mocked(deps.authLockoutGateway.registerFailure).mockRejectedValue(
			new Error("redis down"),
		);
		const service = getAuthLockoutService(deps);

		const status = await service.registerTotpFailure({
			userId: "user-1",
			ipAddress: "203.0.113.10",
		});

		expect(status).toEqual({
			state: "locked",
			remainingAttempts: 0,
			retryAfterSeconds: 60,
		});
	});

	it("continues when clear failures fails", async () => {
		const deps = createTestDeps();
		vi.mocked(deps.authLockoutGateway.clearFailures).mockRejectedValue(
			new Error("redis down"),
		);
		const service = getAuthLockoutService(deps);

		await expect(
			service.clearPasswordFailures({
				email: "user@example.com" as NormalizedEmail,
				ipAddress: "203.0.113.10",
			}),
		).resolves.toBeUndefined();
		expect(deps.logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "auth.lockout.clear_failures_failed",
			}),
		);
	});

	it("maps clear totp failures params to the totp scope", async () => {
		const deps = createTestDeps();
		vi.mocked(deps.authLockoutGateway.clearFailures).mockResolvedValue(
			undefined,
		);
		const service = getAuthLockoutService(deps);

		await service.clearTotpFailures({
			userId: "user-1",
			ipAddress: "203.0.113.10",
		});

		expect(deps.authLockoutGateway.clearFailures).toHaveBeenCalledWith({
			scope: "totp",
			userReference: "user-1",
			ipAddress: "203.0.113.10",
		});
	});

	it("sends email and admin alert on password justLocked", async () => {
		const deps = createTestDeps();
		vi.mocked(deps.authLockoutGateway.registerFailure).mockResolvedValue({
			state: "justLocked",
			retryAfterSeconds: 900,
			lockedBy: "user",
		});
		const service = getAuthLockoutService(deps);

		await service.registerPasswordFailure({
			email: "user@example.com" as NormalizedEmail,
			ipAddress: "203.0.113.10",
		});
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(deps.notificationGateway.sendAdminAlert).toHaveBeenCalledWith(
			expect.objectContaining({
				title: "Auth lockout: password",
			}),
		);
		expect(deps.userExistsByEmail).toHaveBeenCalledWith("user@example.com");
		expect(deps.emailGateway.sendEmail).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "user@example.com",
				subject: "Security alert: account temporarily locked",
			}),
		);
	});

	it("sends email and admin alert on totp justLocked with email", async () => {
		const deps = createTestDeps();
		vi.mocked(deps.authLockoutGateway.registerFailure).mockResolvedValue({
			state: "justLocked",
			retryAfterSeconds: 600,
			lockedBy: "ip",
		});
		const service = getAuthLockoutService(deps);

		await service.registerTotpFailure({
			userId: "user-1",
			ipAddress: "203.0.113.10",
			email: "user@example.com" as NormalizedEmail,
		});
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(deps.notificationGateway.sendAdminAlert).toHaveBeenCalledWith(
			expect.objectContaining({
				title: "Auth lockout: totp",
			}),
		);
		expect(deps.userExistsByEmail).toHaveBeenCalledWith("user@example.com");
		expect(deps.emailGateway.sendEmail).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "user@example.com",
				subject: "Security alert: account temporarily locked",
			}),
		);
	});

	it("sends admin alert but skips email on totp justLocked without email", async () => {
		const deps = createTestDeps();
		vi.mocked(deps.authLockoutGateway.registerFailure).mockResolvedValue({
			state: "justLocked",
			retryAfterSeconds: 600,
			lockedBy: "user",
		});
		const service = getAuthLockoutService(deps);

		await service.registerTotpFailure({
			userId: "user-1",
			ipAddress: "203.0.113.10",
		});
		await Promise.resolve();

		expect(deps.notificationGateway.sendAdminAlert).toHaveBeenCalled();
		expect(deps.emailGateway.sendEmail).not.toHaveBeenCalled();
	});

	it("skips email when email is not in the user table", async () => {
		const deps = createTestDeps();
		vi.mocked(deps.userExistsByEmail).mockResolvedValue(false);
		vi.mocked(deps.authLockoutGateway.registerFailure).mockResolvedValue({
			state: "justLocked",
			retryAfterSeconds: 900,
			lockedBy: "user",
		});
		const service = getAuthLockoutService(deps);

		await service.registerPasswordFailure({
			email: "unknown@example.com" as NormalizedEmail,
			ipAddress: "203.0.113.10",
		});
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(deps.notificationGateway.sendAdminAlert).toHaveBeenCalled();
		expect(deps.userExistsByEmail).toHaveBeenCalledWith("unknown@example.com");
		expect(deps.emailGateway.sendEmail).not.toHaveBeenCalled();
		expect(deps.logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "auth.lockout.notification_email_skipped",
			}),
		);
	});

	it("does not send notifications when already locked", async () => {
		const deps = createTestDeps();
		vi.mocked(deps.authLockoutGateway.registerFailure).mockResolvedValue({
			state: "locked",
			retryAfterSeconds: 300,
			lockedBy: "user",
		});
		const service = getAuthLockoutService(deps);

		await service.registerPasswordFailure({
			email: "user@example.com" as NormalizedEmail,
			ipAddress: "203.0.113.10",
		});
		await Promise.resolve();

		expect(deps.notificationGateway.sendAdminAlert).not.toHaveBeenCalled();
		expect(deps.emailGateway.sendEmail).not.toHaveBeenCalled();
	});

	it("returns correct status even when notifications fail", async () => {
		const deps = createTestDeps();
		vi.mocked(deps.authLockoutGateway.registerFailure).mockResolvedValue({
			state: "justLocked",
			retryAfterSeconds: 900,
			lockedBy: "user",
		});
		vi.mocked(deps.emailGateway.sendEmail).mockRejectedValue(
			new Error("email service down"),
		);
		vi.mocked(deps.notificationGateway.sendAdminAlert).mockRejectedValue(
			new Error("pushover down"),
		);
		const service = getAuthLockoutService(deps);

		const status = await service.registerPasswordFailure({
			email: "user@example.com" as NormalizedEmail,
			ipAddress: "203.0.113.10",
		});

		expect(status).toEqual({
			state: "locked",
			remainingAttempts: 0,
			retryAfterSeconds: 900,
		});

		// Flush microtasks so .catch() handlers run
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(deps.logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "auth.lockout.admin_alert_failed",
			}),
		);
		expect(deps.logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "auth.lockout.notification_email_failed",
			}),
		);
	});
});
