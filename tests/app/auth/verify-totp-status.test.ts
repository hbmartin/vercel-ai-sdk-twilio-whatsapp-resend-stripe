import { AuthError } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

vi.mock("next-auth", () => {
	class MockAuthError extends Error {
		name = "AuthError";
	}

	return { AuthError: MockAuthError };
});

const mocks = vi.hoisted(() => ({
	getPendingTotpState: vi.fn(),
	getTotpLockoutStatus: vi.fn(),
	loggerWarn: vi.fn(),
}));

vi.mock("@/app/(auth)/totp", () => ({
	getPendingTotpState: mocks.getPendingTotpState,
}));

vi.mock("@/app/composition/auth-lockout", () => ({
	getAuthLockoutService: vi.fn(() => ({
		getTotpLockoutStatus: mocks.getTotpLockoutStatus,
	})),
}));

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: vi.fn(() => ({
		warn: mocks.loggerWarn,
	})),
}));

describe("app/(auth)/verify-totp-status", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.getPendingTotpState.mockResolvedValue({
			token: "pending-token",
			userId: "user-1",
			email: "user@example.com",
		});
		mocks.getTotpLockoutStatus.mockResolvedValue({
			state: "unlocked",
			remainingAttempts: 3,
		});
	});

	it("returns failed when no pending TOTP state exists", async () => {
		mocks.getPendingTotpState.mockResolvedValue(null);
		const { getTotpPrecheckResult } = await import(
			"@/app/(auth)/verify-totp-status"
		);

		const result = await getTotpPrecheckResult({ ipAddress: "203.0.113.10" });

		expect(result).toEqual({ status: "failed" });
		expect(mocks.getTotpLockoutStatus).not.toHaveBeenCalled();
	});

	it("returns locked_out with retryAfterSeconds when TOTP lockout is active", async () => {
		mocks.getTotpLockoutStatus.mockResolvedValue({
			state: "locked",
			remainingAttempts: 0,
			retryAfterSeconds: 120,
		});
		const { getTotpPrecheckResult } = await import(
			"@/app/(auth)/verify-totp-status"
		);

		const result = await getTotpPrecheckResult({ ipAddress: "203.0.113.10" });

		expect(result).toEqual({ status: "locked_out", retryAfterSeconds: 120 });
		expect(mocks.getPendingTotpState).toHaveBeenCalledOnce();
		expect(mocks.getTotpLockoutStatus).toHaveBeenCalledWith({
			userId: "user-1",
			ipAddress: "203.0.113.10",
		});
	});

	it("returns ready when pending state exists and user is not locked", async () => {
		const { getTotpPrecheckResult } = await import(
			"@/app/(auth)/verify-totp-status"
		);

		const result = await getTotpPrecheckResult({ ipAddress: "203.0.113.10" });

		expect(result).toEqual({ status: "ready" });
		expect(mocks.getPendingTotpState).toHaveBeenCalledOnce();
		expect(mocks.getTotpLockoutStatus).toHaveBeenCalledWith({
			userId: "user-1",
			ipAddress: "203.0.113.10",
		});
	});

	it("maps Zod errors to invalid_data", async () => {
		const { mapTotpErrorToStatus } = await import(
			"@/app/(auth)/verify-totp-status"
		);

		const result = await mapTotpErrorToStatus(
			new z.ZodError([
				{
					code: "custom",
					path: ["totpCode"],
					message: "Invalid TOTP code",
				},
			]),
		);

		expect(result).toEqual({ status: "invalid_data" });
	});

	it("maps non-auth errors to null", async () => {
		const { mapTotpErrorToStatus } = await import(
			"@/app/(auth)/verify-totp-status"
		);

		const result = await mapTotpErrorToStatus(new Error("unexpected"));

		expect(result).toBeNull();
	});

	it("returns locked_out for auth errors when the pending user is locked", async () => {
		mocks.getTotpLockoutStatus.mockResolvedValue({
			state: "locked",
			remainingAttempts: 0,
			retryAfterSeconds: 900,
		});
		const { mapTotpErrorToStatus } = await import(
			"@/app/(auth)/verify-totp-status"
		);

		const result = await mapTotpErrorToStatus(
			new AuthError("CredentialsSignin"),
			{
				ipAddress: "203.0.113.10",
			},
		);

		expect(result).toEqual({ status: "locked_out", retryAfterSeconds: 900 });
		expect(mocks.getPendingTotpState).toHaveBeenCalledOnce();
		expect(mocks.getTotpLockoutStatus).toHaveBeenCalledWith({
			userId: "user-1",
			ipAddress: "203.0.113.10",
		});
	});

	it("returns failed and logs when getPendingTotpState throws during mapping", async () => {
		mocks.getPendingTotpState.mockRejectedValue(
			new Error("session store down"),
		);
		const { mapTotpErrorToStatus } = await import(
			"@/app/(auth)/verify-totp-status"
		);

		const result = await mapTotpErrorToStatus(
			new AuthError("CredentialsSignin"),
		);

		expect(result).toEqual({ status: "failed" });
		expect(mocks.loggerWarn).toHaveBeenCalledWith(
			expect.objectContaining({ event: "totp_error_mapping_failed" }),
		);
	});

	it("returns failed and logs when getTotpLockoutStatus throws during mapping", async () => {
		mocks.getTotpLockoutStatus.mockRejectedValue(new Error("redis down"));
		const { mapTotpErrorToStatus } = await import(
			"@/app/(auth)/verify-totp-status"
		);

		const result = await mapTotpErrorToStatus(
			new AuthError("CredentialsSignin"),
		);

		expect(result).toEqual({ status: "failed" });
		expect(mocks.loggerWarn).toHaveBeenCalledWith(
			expect.objectContaining({ event: "totp_error_mapping_failed" }),
		);
	});

	it("returns failed for auth errors when pending state is missing", async () => {
		mocks.getPendingTotpState.mockResolvedValue(null);
		const { mapTotpErrorToStatus } = await import(
			"@/app/(auth)/verify-totp-status"
		);

		const result = await mapTotpErrorToStatus(
			new AuthError("CredentialsSignin"),
		);

		expect(result).toEqual({ status: "failed" });
		expect(mocks.getTotpLockoutStatus).not.toHaveBeenCalled();
	});
});
