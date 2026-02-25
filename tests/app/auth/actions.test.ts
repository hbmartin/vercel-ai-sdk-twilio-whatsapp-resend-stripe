import { AuthError } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { login, verifyTotp } from "@/app/(auth)/actions";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
	authenticateSession: vi.fn(),
	createPendingTotpState: vi.fn(),
	getPendingTotpState: vi.fn(),
	hasActiveTotpEnrollmentLink: vi.fn(),
	issueEnrollmentLink: vi.fn(),
	getPasswordLockoutStatus: vi.fn(),
	registerPasswordFailure: vi.fn(),
	clearPasswordFailures: vi.fn(),
	getTotpLockoutStatus: vi.fn(),
	signIn: vi.fn(),
	redirect: vi.fn(),
	headers: vi.fn(),
	logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock("next/headers", () => ({
	headers: mocks.headers,
}));

vi.mock("next/navigation", () => ({
	redirect: mocks.redirect,
}));

vi.mock("@/app/composition/users", () => ({
	getUserUseCases: vi.fn(() => ({
		authenticateSession: mocks.authenticateSession,
	})),
}));

vi.mock("@/app/composition/auth-lockout", () => ({
	getAuthLockoutService: vi.fn(() => ({
		getPasswordLockoutStatus: mocks.getPasswordLockoutStatus,
		registerPasswordFailure: mocks.registerPasswordFailure,
		clearPasswordFailures: mocks.clearPasswordFailures,
		getTotpLockoutStatus: mocks.getTotpLockoutStatus,
	})),
}));

vi.mock("@/app/(auth)/totp", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/app/(auth)/totp")>();
	return {
		...actual,
		createPendingTotpState: mocks.createPendingTotpState,
		getPendingTotpState: mocks.getPendingTotpState,
		hasActiveTotpEnrollmentLink: mocks.hasActiveTotpEnrollmentLink,
		issueEnrollmentLink: mocks.issueEnrollmentLink,
	};
});

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: () => mocks.logger,
}));

vi.mock("next-auth", () => {
	class AuthError extends Error {
		name = "AuthError";
	}
	return { AuthError };
});

vi.mock("@/app/(auth)/auth", () => ({
	signIn: mocks.signIn,
}));

function makeFormData(fields: Record<string, string>): FormData {
	const fd = new FormData();
	for (const [key, value] of Object.entries(fields)) {
		fd.set(key, value);
	}
	return fd;
}

const idle = { status: "idle" } as const;

const TEST_IP = "203.0.113.10";
const VALID_PASSWORD = "StrongPass123!";

describe("app/(auth)/actions - login", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.headers.mockResolvedValue(
			new Headers({
				"x-forwarded-for": `${TEST_IP}, 198.51.100.1`,
			}),
		);
		mocks.createPendingTotpState.mockResolvedValue(undefined);
		mocks.issueEnrollmentLink.mockResolvedValue(undefined);
		mocks.clearPasswordFailures.mockResolvedValue(undefined);
		mocks.getPasswordLockoutStatus.mockResolvedValue({
			state: "unlocked",
			remainingAttempts: 3,
		});
		mocks.registerPasswordFailure.mockResolvedValue({
			state: "unlocked",
			remainingAttempts: 2,
		});
	});

	it("returns failed when authenticateSession returns null", async () => {
		mocks.authenticateSession.mockResolvedValue(null);

		const result = await login(
			idle,
			makeFormData({ email: "user@example.com", password: VALID_PASSWORD }),
		);

		expect(result).toEqual({ status: "failed" });
		expect(mocks.authenticateSession).toHaveBeenCalledOnce();
		expect(mocks.registerPasswordFailure).toHaveBeenCalledWith({
			email: "user@example.com",
			ipAddress: TEST_IP,
		});
	});

	it("returns locked_out with retryAfterSeconds when password lockout is active", async () => {
		mocks.getPasswordLockoutStatus.mockResolvedValue({
			state: "locked",
			remainingAttempts: 0,
			retryAfterSeconds: 120,
		});

		const result = await login(
			idle,
			makeFormData({ email: "user@example.com", password: VALID_PASSWORD }),
		);

		expect(result).toEqual({ status: "locked_out", retryAfterSeconds: 120 });
		expect(mocks.authenticateSession).not.toHaveBeenCalled();
	});

	it("returns locked_out with retryAfterSeconds when failure reaches threshold", async () => {
		mocks.authenticateSession.mockResolvedValue(null);
		mocks.registerPasswordFailure.mockResolvedValue({
			state: "locked",
			remainingAttempts: 0,
			retryAfterSeconds: 900,
		});

		const result = await login(
			idle,
			makeFormData({ email: "user@example.com", password: VALID_PASSWORD }),
		);

		expect(result).toEqual({ status: "locked_out", retryAfterSeconds: 900 });
	});

	it("returns invalid_data when form data fails validation", async () => {
		const result = await login(idle, makeFormData({ email: "", password: "" }));

		expect(result).toEqual({ status: "invalid_data" });
		expect(mocks.authenticateSession).not.toHaveBeenCalled();
		expect(mocks.getPasswordLockoutStatus).not.toHaveBeenCalled();
	});

	it("returns enrollment_required and issues link when TOTP not enabled and no active enrollment", async () => {
		mocks.authenticateSession.mockResolvedValue({
			id: "user-1",
			email: "user@example.com",
			isTotpEnabled: false,
			totpSecretEncrypted: null,
		});
		mocks.hasActiveTotpEnrollmentLink.mockResolvedValue(false);

		const result = await login(
			idle,
			makeFormData({ email: "user@example.com", password: VALID_PASSWORD }),
		);

		expect(result).toEqual({ status: "enrollment_required" });
		expect(mocks.clearPasswordFailures).toHaveBeenCalledWith({
			email: "user@example.com",
			ipAddress: TEST_IP,
		});
		expect(mocks.hasActiveTotpEnrollmentLink).toHaveBeenCalledWith({
			userId: "user-1",
		});
		expect(mocks.issueEnrollmentLink).toHaveBeenCalledWith({
			userId: "user-1",
			email: "user@example.com",
		});
	});

	it("returns totp_required and creates pending state when TOTP is enabled", async () => {
		mocks.authenticateSession.mockResolvedValue({
			id: "user-1",
			email: "user@example.com",
			isTotpEnabled: true,
			totpSecretEncrypted: "encrypted-secret",
		});

		const result = await login(
			idle,
			makeFormData({ email: "user@example.com", password: VALID_PASSWORD }),
		);

		expect(result).toEqual({ status: "totp_required" });
		expect(mocks.createPendingTotpState).toHaveBeenCalledWith({
			userId: "user-1",
			email: "user@example.com",
		});
	});
});

describe("app/(auth)/actions - verifyTotp", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.headers.mockResolvedValue(
			new Headers({
				"x-forwarded-for": `${TEST_IP}, 198.51.100.1`,
			}),
		);
		mocks.getPendingTotpState.mockResolvedValue({
			token: "pending-token",
			userId: "user-1",
			email: "user@example.com",
		});
		mocks.getTotpLockoutStatus.mockResolvedValue({
			state: "unlocked",
			remainingAttempts: 3,
		});
		mocks.signIn.mockResolvedValue(undefined);
	});

	it("redirects to /admin after successful signIn", async () => {
		await verifyTotp(idle, makeFormData({ totpCode: "123456" }));

		expect(mocks.redirect).toHaveBeenCalledWith("/admin");
		expect(mocks.signIn).toHaveBeenCalledWith("credentials", {
			totpCode: "123456",
			redirect: false,
		});
	});

	it("redirects to provided safe redirectUrl after successful signIn", async () => {
		await verifyTotp(
			idle,
			makeFormData({ totpCode: "123456", redirectUrl: "/dashboard" }),
		);

		expect(mocks.redirect).toHaveBeenCalledWith("/dashboard");
	});

	it("returns invalid_data for malformed TOTP code", async () => {
		const result = await verifyTotp(idle, makeFormData({ totpCode: "12" }));

		expect(result).toEqual({ status: "invalid_data" });
		expect(mocks.signIn).not.toHaveBeenCalled();
	});

	it("returns failed when pending state is missing", async () => {
		mocks.getPendingTotpState.mockResolvedValue(null);

		const result = await verifyTotp(idle, makeFormData({ totpCode: "123456" }));

		expect(result).toEqual({ status: "failed" });
		expect(mocks.signIn).not.toHaveBeenCalled();
	});

	it("returns locked_out with retryAfterSeconds when TOTP lockout is active", async () => {
		mocks.getTotpLockoutStatus.mockResolvedValue({
			state: "locked",
			remainingAttempts: 0,
			retryAfterSeconds: 120,
		});

		const result = await verifyTotp(idle, makeFormData({ totpCode: "123456" }));

		expect(result).toEqual({ status: "locked_out", retryAfterSeconds: 120 });
		expect(mocks.signIn).not.toHaveBeenCalled();
	});

	it("returns failed on AuthError when TOTP is not locked", async () => {
		mocks.signIn.mockRejectedValue(new AuthError());

		const result = await verifyTotp(idle, makeFormData({ totpCode: "123456" }));

		expect(result).toEqual({ status: "failed" });
	});

	it("returns locked_out with retryAfterSeconds on AuthError when TOTP lockout becomes active", async () => {
		mocks.signIn.mockRejectedValue(new AuthError());
		mocks.getTotpLockoutStatus
			.mockResolvedValueOnce({ state: "unlocked", remainingAttempts: 1 })
			.mockResolvedValueOnce({
				state: "locked",
				remainingAttempts: 0,
				retryAfterSeconds: 900,
			});

		const result = await verifyTotp(idle, makeFormData({ totpCode: "123456" }));

		expect(result).toEqual({ status: "locked_out", retryAfterSeconds: 900 });
	});
});
