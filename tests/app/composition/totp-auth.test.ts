import { Buffer } from "node:buffer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { NormalizedEmail } from "@/modules/kernel";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => {
	const cacheGateway = {
		get: vi.fn(),
		set: vi.fn(),
		delete: vi.fn(),
	};

	const logger = {
		debug: vi.fn(),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	};

	return {
		randomBytes: vi.fn(() => Buffer.alloc(24, 1)),
		createCacheGateway: vi.fn(() => cacheGateway),
		cacheGateway,
		getUserUseCases: vi.fn(() => ({
			authenticateSession: vi.fn(),
			setUserTotp: vi.fn(),
		})),
		getEmailGateway: vi.fn(() => ({
			sendEmail: vi.fn(),
		})),
		logger,
		createLogger: vi.fn(() => logger),
		getDefaultClock: vi.fn(() => ({
			now: () => new Date("2026-01-01T00:00:00.000Z"),
		})),
	};
});

vi.mock("node:crypto", () => ({
	default: {
		randomBytes: mocks.randomBytes,
	},
	randomBytes: mocks.randomBytes,
}));

vi.mock("@/modules/kernel", () => ({
	normalizedEmailSchema: z.string().email(),
}));

vi.mock("@/app/composition/email", () => ({
	getEmailGateway: mocks.getEmailGateway,
}));

vi.mock("@/app/composition/users", () => ({
	getUserUseCases: mocks.getUserUseCases,
}));

vi.mock("@/modules/email/templates/totp-enrollment-email-template", () => ({
	TotpEnrollmentEmailTemplate: vi.fn(() => null),
}));

vi.mock("@/modules/kernel/config/app-url", () => ({
	getAppUrl: vi.fn(() => "https://example.com"),
}));

vi.mock("@/modules/kernel/domain", () => ({
	asUserId: vi.fn((value: string) => value),
}));

vi.mock("@/modules/kernel/infrastructure/cache", () => ({
	createCacheGateway: mocks.createCacheGateway,
}));

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: mocks.createLogger,
}));

vi.mock("@/modules/users/infrastructure/totp/totp-authenticator", () => ({
	buildTotpUri: vi.fn(() => "otpauth://totp/test"),
	createTotpSecret: vi.fn(() => "totp-secret"),
	validateTotpToken: vi.fn(() => true),
}));

vi.mock("@/app/composition/clock", () => ({
	getDefaultClock: mocks.getDefaultClock,
}));

describe("app/composition/totp-auth", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
		mocks.cacheGateway.get.mockReset();
		mocks.cacheGateway.set.mockReset();
		mocks.cacheGateway.delete.mockReset();
		mocks.cacheGateway.set.mockResolvedValue(undefined);
		mocks.cacheGateway.delete.mockResolvedValue(undefined);
	});

	it("stores pending state when creating a pending token", async () => {
		const { getTotpAuthService, resetTotpAuthService } = await import(
			"@/app/composition/totp-auth"
		);
		resetTotpAuthService();
		const service = getTotpAuthService();

		const token = await service.createPendingToken({
			userId: "user-1",
			email: "user@example.com" as NormalizedEmail,
		});

		expect(token).toHaveLength(48);
		expect(mocks.cacheGateway.set).toHaveBeenCalledWith(
			expect.objectContaining({ name: "auth.totp.pending" }),
			expect.objectContaining({ token }),
			{ userId: "user-1", email: "user@example.com" },
		);
	});

	it("does not delete pending state during getPending", async () => {
		mocks.cacheGateway.get.mockResolvedValue({
			userId: "user-1",
			email: "user@example.com" as NormalizedEmail,
		});

		const { getTotpAuthService, resetTotpAuthService } = await import(
			"@/app/composition/totp-auth"
		);
		resetTotpAuthService();
		const service = getTotpAuthService();

		const pending = await service.getPending({ token: "pending-token" });

		expect(pending).toEqual({ userId: "user-1", email: "user@example.com" });
		expect(mocks.cacheGateway.get).toHaveBeenCalledWith(
			expect.objectContaining({ name: "auth.totp.pending" }),
			{ token: "pending-token" },
		);
		expect(mocks.cacheGateway.delete).not.toHaveBeenCalled();
	});

	it("deletes pending state when clearPending is called", async () => {
		const { getTotpAuthService, resetTotpAuthService } = await import(
			"@/app/composition/totp-auth"
		);
		resetTotpAuthService();
		const service = getTotpAuthService();

		await service.clearPending({ token: "pending-token" });

		expect(mocks.cacheGateway.delete).toHaveBeenCalledWith(
			expect.objectContaining({ name: "auth.totp.pending" }),
			{ token: "pending-token" },
		);
	});

	it("deletes old enrollment token when issuing a new enrollment link", async () => {
		mocks.cacheGateway.get.mockResolvedValueOnce({ token: "old-token" });

		const { getTotpAuthService, resetTotpAuthService } = await import(
			"@/app/composition/totp-auth"
		);
		resetTotpAuthService();
		const service = getTotpAuthService();

		await service.issueEnrollmentLink({
			userId: "user-1",
			email: "user@example.com" as NormalizedEmail,
		});

		expect(mocks.cacheGateway.get).toHaveBeenCalledWith(
			expect.objectContaining({ name: "auth.totp.enrollment.user" }),
			{ userId: "user-1" },
		);
		expect(mocks.cacheGateway.delete).toHaveBeenCalledWith(
			expect.objectContaining({ name: "auth.totp.enrollment" }),
			{ token: "old-token" },
		);
	});

	it("skips delete when no prior enrollment exists for user", async () => {
		mocks.cacheGateway.get.mockResolvedValueOnce(null);

		const { getTotpAuthService, resetTotpAuthService } = await import(
			"@/app/composition/totp-auth"
		);
		resetTotpAuthService();
		const service = getTotpAuthService();

		await service.issueEnrollmentLink({
			userId: "user-1",
			email: "user@example.com" as NormalizedEmail,
		});

		expect(mocks.cacheGateway.delete).not.toHaveBeenCalledWith(
			expect.objectContaining({ name: "auth.totp.enrollment" }),
			expect.anything(),
		);
		expect(mocks.cacheGateway.set).toHaveBeenCalledWith(
			expect.objectContaining({ name: "auth.totp.enrollment" }),
			expect.any(Object),
			expect.objectContaining({ userId: "user-1", secret: "totp-secret" }),
		);
	});

	describe("pending state lifecycle", () => {
		async function setupService() {
			const { getTotpAuthService, resetTotpAuthService } = await import(
				"@/app/composition/totp-auth"
			);
			resetTotpAuthService();
			return getTotpAuthService();
		}

		it("getPending returns data without deleting, allowing retry", async () => {
			const pendingData = {
				userId: "user-1",
				email: "user@example.com" as NormalizedEmail,
			};
			mocks.cacheGateway.get.mockResolvedValue(pendingData);

			const service = await setupService();

			const first = await service.getPending({ token: "tok" });
			const second = await service.getPending({ token: "tok" });

			expect(first).toEqual(pendingData);
			expect(second).toEqual(pendingData);
			expect(mocks.cacheGateway.get).toHaveBeenCalledTimes(2);
			expect(mocks.cacheGateway.delete).not.toHaveBeenCalled();
		});

		it("clearPending removes the token so subsequent consume returns null", async () => {
			const pendingData = {
				userId: "user-1",
				email: "user@example.com" as NormalizedEmail,
			};
			mocks.cacheGateway.get
				.mockResolvedValueOnce(pendingData)
				.mockResolvedValueOnce(null);

			const service = await setupService();

			const before = await service.getPending({ token: "tok" });
			expect(before).toEqual(pendingData);

			await service.clearPending({ token: "tok" });
			expect(mocks.cacheGateway.delete).toHaveBeenCalledWith(
				expect.objectContaining({ name: "auth.totp.pending" }),
				{ token: "tok" },
			);

			const after = await service.getPending({ token: "tok" });
			expect(after).toBeNull();
		});
	});

	it("returns true from hasActiveEnrollmentLink when enrollment exists", async () => {
		mocks.cacheGateway.get.mockResolvedValueOnce({ token: "some-token" });

		const { getTotpAuthService, resetTotpAuthService } = await import(
			"@/app/composition/totp-auth"
		);
		resetTotpAuthService();
		const service = getTotpAuthService();

		const result = await service.hasActiveEnrollmentLink({
			userId: "user-1",
		});

		expect(result).toBe(true);
		expect(mocks.cacheGateway.get).toHaveBeenCalledWith(
			expect.objectContaining({ name: "auth.totp.enrollment.user" }),
			{ userId: "user-1" },
		);
	});

	it("returns false from hasActiveEnrollmentLink when no enrollment exists", async () => {
		mocks.cacheGateway.get.mockResolvedValueOnce(null);

		const { getTotpAuthService, resetTotpAuthService } = await import(
			"@/app/composition/totp-auth"
		);
		resetTotpAuthService();
		const service = getTotpAuthService();

		const result = await service.hasActiveEnrollmentLink({
			userId: "user-1",
		});

		expect(result).toBe(false);
	});

	it("returns enrollment state for a valid token", async () => {
		const state = {
			userId: "user-1",
			email: "user@example.com",
			secret: "totp-secret",
		};
		mocks.cacheGateway.get.mockResolvedValueOnce(state);

		const { getTotpAuthService, resetTotpAuthService } = await import(
			"@/app/composition/totp-auth"
		);
		resetTotpAuthService();
		const service = getTotpAuthService();

		const result = await service.getEnrollmentState("tok-1");

		expect(result).toEqual(state);
		expect(mocks.cacheGateway.get).toHaveBeenCalledWith(
			expect.objectContaining({ name: "auth.totp.enrollment" }),
			{ token: "tok-1" },
		);
	});

	it("returns null from getEnrollmentState for an unknown token", async () => {
		mocks.cacheGateway.get.mockResolvedValueOnce(null);

		const { getTotpAuthService, resetTotpAuthService } = await import(
			"@/app/composition/totp-auth"
		);
		resetTotpAuthService();
		const service = getTotpAuthService();

		const result = await service.getEnrollmentState("unknown");

		expect(result).toBeNull();
	});

	describe("finalizeEnrollment", () => {
		async function setupService() {
			const { getTotpAuthService, resetTotpAuthService } = await import(
				"@/app/composition/totp-auth"
			);
			resetTotpAuthService();
			return getTotpAuthService();
		}

		it("rejects when enrollment state not found", async () => {
			mocks.cacheGateway.get.mockResolvedValueOnce(null);
			const service = await setupService();

			const result = await service.finalizeEnrollment({
				token: "missing-token",
				password: "pass",
				totpCode: "123456",
			});

			expect(result).toEqual({
				success: false,
				reason: "enrollment_not_found",
			});
		});

		it("rejects stale token when enrollmentUserPolicy points to a different token", async () => {
			mocks.cacheGateway.get
				.mockResolvedValueOnce({
					userId: "user-1",
					email: "user@example.com",
					secret: "old-secret",
				})
				.mockResolvedValueOnce({ token: "newer-token" });

			const service = await setupService();

			const result = await service.finalizeEnrollment({
				token: "old-token",
				password: "pass",
				totpCode: "123456",
			});

			expect(result).toEqual({
				success: false,
				reason: "enrollment_not_found",
			});
		});

		it("logs a warning when a stale token mismatch is detected", async () => {
			mocks.cacheGateway.get
				.mockResolvedValueOnce({
					userId: "user-1",
					email: "user@example.com",
					secret: "old-secret",
				})
				.mockResolvedValueOnce({ token: "newer-token" });

			const service = await setupService();

			await service.finalizeEnrollment({
				token: "old-token",
				password: "pass",
				totpCode: "123456",
			});

			expect(mocks.logger.warn).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "auth.totp.stale_token_used",
					details: { userId: "user-1" },
				}),
			);
		});

		it("rejects when enrollmentUserPolicy has no entry for the user", async () => {
			mocks.cacheGateway.get
				.mockResolvedValueOnce({
					userId: "user-1",
					email: "user@example.com",
					secret: "secret",
				})
				.mockResolvedValueOnce(null);

			const service = await setupService();

			const result = await service.finalizeEnrollment({
				token: "some-token",
				password: "pass",
				totpCode: "123456",
			});

			expect(result).toEqual({
				success: false,
				reason: "enrollment_not_found",
			});
		});

		it("logs a warning when enrollmentUserPolicy returns null", async () => {
			mocks.cacheGateway.get
				.mockResolvedValueOnce({
					userId: "user-1",
					email: "user@example.com",
					secret: "secret",
				})
				.mockResolvedValueOnce(null);

			const service = await setupService();

			await service.finalizeEnrollment({
				token: "some-token",
				password: "pass",
				totpCode: "123456",
			});

			expect(mocks.logger.warn).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "auth.totp.stale_token_used",
					details: { userId: "user-1" },
				}),
			);
		});

		it("rejects when authentication returns null", async () => {
			const useCases = {
				authenticateSession: vi.fn().mockResolvedValue(null),
				setUserTotp: vi.fn(),
			};
			mocks.getUserUseCases.mockReturnValue(useCases);
			mocks.cacheGateway.get
				.mockResolvedValueOnce({
					userId: "user-1",
					email: "user@example.com",
					secret: "totp-secret",
				})
				.mockResolvedValueOnce({ token: "valid-token" });

			const service = await setupService();

			const result = await service.finalizeEnrollment({
				token: "valid-token",
				password: "wrong-pass",
				totpCode: "123456",
			});

			expect(result).toEqual({ success: false, reason: "auth_failed" });
		});

		it("rejects when authenticated user id does not match enrollment", async () => {
			const useCases = {
				authenticateSession: vi
					.fn()
					.mockResolvedValue({ id: "different-user" }),
				setUserTotp: vi.fn(),
			};
			mocks.getUserUseCases.mockReturnValue(useCases);
			mocks.cacheGateway.get
				.mockResolvedValueOnce({
					userId: "user-1",
					email: "user@example.com",
					secret: "totp-secret",
				})
				.mockResolvedValueOnce({ token: "valid-token" });

			const service = await setupService();

			const result = await service.finalizeEnrollment({
				token: "valid-token",
				password: "pass",
				totpCode: "123456",
			});

			expect(result).toEqual({ success: false, reason: "auth_failed" });
		});

		it("rejects when TOTP code is invalid", async () => {
			const useCases = {
				authenticateSession: vi.fn().mockResolvedValue({ id: "user-1" }),
				setUserTotp: vi.fn(),
			};
			mocks.getUserUseCases.mockReturnValue(useCases);
			mocks.cacheGateway.get
				.mockResolvedValueOnce({
					userId: "user-1",
					email: "user@example.com",
					secret: "totp-secret",
				})
				.mockResolvedValueOnce({ token: "valid-token" });

			const { validateTotpToken } = await import(
				"@/modules/users/infrastructure/totp/totp-authenticator"
			);
			vi.mocked(validateTotpToken).mockReturnValueOnce(false);

			const service = await setupService();

			const result = await service.finalizeEnrollment({
				token: "valid-token",
				password: "pass",
				totpCode: "000000",
			});

			expect(result).toEqual({ success: false, reason: "totp_invalid" });
		});

		it("rejects when setUserTotp fails", async () => {
			const useCases = {
				authenticateSession: vi.fn().mockResolvedValue({ id: "user-1" }),
				setUserTotp: vi.fn().mockResolvedValue(false),
			};
			mocks.getUserUseCases.mockReturnValue(useCases);
			mocks.cacheGateway.get
				.mockResolvedValueOnce({
					userId: "user-1",
					email: "user@example.com",
					secret: "totp-secret",
				})
				.mockResolvedValueOnce({ token: "valid-token" });

			const service = await setupService();

			const result = await service.finalizeEnrollment({
				token: "valid-token",
				password: "pass",
				totpCode: "123456",
			});

			expect(result).toEqual({
				success: false,
				reason: "update_failed",
			});
			expect(mocks.cacheGateway.delete).not.toHaveBeenCalled();
		});

		it("succeeds when token matches current enrollment", async () => {
			const useCases = {
				authenticateSession: vi.fn().mockResolvedValue({ id: "user-1" }),
				setUserTotp: vi.fn().mockResolvedValue(true),
			};
			mocks.getUserUseCases.mockReturnValue(useCases);
			mocks.cacheGateway.get
				.mockResolvedValueOnce({
					userId: "user-1",
					email: "user@example.com",
					secret: "totp-secret",
				})
				.mockResolvedValueOnce({ token: "valid-token" });

			const service = await setupService();

			const result = await service.finalizeEnrollment({
				token: "valid-token",
				password: "pass",
				totpCode: "123456",
			});

			expect(result).toEqual({ success: true });
			expect(useCases.setUserTotp).toHaveBeenCalledWith({
				userId: "user-1",
				secret: "totp-secret",
			});
			expect(mocks.cacheGateway.delete).toHaveBeenCalledWith(
				expect.objectContaining({ name: "auth.totp.enrollment" }),
				{ token: "valid-token" },
			);
			expect(mocks.cacheGateway.delete).toHaveBeenCalledWith(
				expect.objectContaining({ name: "auth.totp.enrollment.user" }),
				{ userId: "user-1" },
			);
		});
	});
});
