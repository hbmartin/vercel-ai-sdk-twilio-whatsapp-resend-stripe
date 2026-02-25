import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => {
	const cookieStore = {
		get: vi.fn(),
		set: vi.fn(),
		delete: vi.fn(),
	};

	return {
		cookies: vi.fn(async () => cookieStore),
		cookieStore,
		createPendingToken: vi.fn(),
		getPending: vi.fn(),
		clearPending: vi.fn(),
		hasActiveEnrollmentLink: vi.fn(),
		issueEnrollmentLink: vi.fn(),
		getEnrollmentState: vi.fn(),
		finalizeEnrollment: vi.fn(),
		buildTotpUri: vi.fn(),
	};
});

const environment = vi.hoisted(() => ({
	isDevelopmentEnvironment: false,
}));

vi.mock("next/headers", () => ({
	cookies: mocks.cookies,
}));

vi.mock("@/modules/kernel/config/environment", () => ({
	get isDevelopmentEnvironment() {
		return environment.isDevelopmentEnvironment;
	},
}));

vi.mock("@/app/composition/totp-auth", () => ({
	getTotpAuthService: vi.fn(() => ({
		createPendingToken: mocks.createPendingToken,
		getPending: mocks.getPending,
		clearPending: mocks.clearPending,
		hasActiveEnrollmentLink: mocks.hasActiveEnrollmentLink,
		issueEnrollmentLink: mocks.issueEnrollmentLink,
		getEnrollmentState: mocks.getEnrollmentState,
		finalizeEnrollment: mocks.finalizeEnrollment,
		buildTotpUri: mocks.buildTotpUri,
	})),
}));

describe("app/(auth)/totp", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
		environment.isDevelopmentEnvironment = false;
		mocks.cookieStore.get.mockReset();
		mocks.cookieStore.set.mockReset();
		mocks.cookieStore.delete.mockReset();
		mocks.createPendingToken.mockReset();
		mocks.getPending.mockReset();
		mocks.clearPending.mockReset();
		mocks.createPendingToken.mockResolvedValue("pending-token");
		mocks.clearPending.mockResolvedValue(undefined);
	});

	it("persists pending token in cookie when TOTP is required", async () => {
		const { createPendingTotpState } = await import("@/app/(auth)/totp");

		await createPendingTotpState({
			userId: "user-1",
			email: "user@example.com",
		});

		expect(mocks.createPendingToken).toHaveBeenCalledWith({
			userId: "user-1",
			email: "user@example.com",
		});
		expect(mocks.cookieStore.set).toHaveBeenCalledWith(
			"__Host-auth-totp-pending",
			"pending-token",
			expect.objectContaining({
				httpOnly: true,
				secure: true,
				sameSite: "lax",
				path: "/",
				maxAge: 600,
			}),
		);
	});

	it("uses non-prefixed pending cookie name in development", async () => {
		environment.isDevelopmentEnvironment = true;
		const { createPendingTotpState } = await import("@/app/(auth)/totp");

		await createPendingTotpState({
			userId: "user-1",
			email: "user@example.com",
		});

		expect(mocks.cookieStore.set).toHaveBeenCalledWith(
			"auth-totp-pending",
			"pending-token",
			expect.objectContaining({
				secure: false,
			}),
		);
	});

	it("reads pending state without clearing the cookie so users can retry", async () => {
		mocks.cookieStore.get.mockReturnValue({ value: "pending-token" });
		mocks.getPending.mockResolvedValue({
			userId: "user-1",
			email: "user@example.com",
		});

		const { getPendingTotpState } = await import("@/app/(auth)/totp");

		const pending = await getPendingTotpState();

		expect(pending).toEqual({
			token: "pending-token",
			userId: "user-1",
			email: "user@example.com",
		});
		expect(mocks.getPending).toHaveBeenCalledWith({
			token: "pending-token",
		});
		expect(mocks.cookieStore.delete).not.toHaveBeenCalled();
	});

	it("clears both cache and cookie after successful verification", async () => {
		const { clearPendingTotpState } = await import("@/app/(auth)/totp");

		await clearPendingTotpState({ token: "pending-token" });

		expect(mocks.clearPending).toHaveBeenCalledWith({ token: "pending-token" });
		expect(mocks.cookieStore.delete).toHaveBeenCalledWith(
			"__Host-auth-totp-pending",
		);
	});

	it("returns null when no pending cookie exists", async () => {
		mocks.cookieStore.get.mockReturnValue(undefined);

		const { getPendingTotpState } = await import("@/app/(auth)/totp");

		const pending = await getPendingTotpState();

		expect(pending).toBeNull();
		expect(mocks.getPending).not.toHaveBeenCalled();
	});

	it("returns null when cookie exists but cache entry is missing", async () => {
		mocks.cookieStore.get.mockReturnValue({ value: "stale-token" });
		mocks.getPending.mockResolvedValue(null);

		const { getPendingTotpState } = await import("@/app/(auth)/totp");

		const pending = await getPendingTotpState();

		expect(pending).toBeNull();
		expect(mocks.getPending).toHaveBeenCalledWith({
			token: "stale-token",
		});
	});

	it("delegates hasActiveTotpEnrollmentLink to service", async () => {
		mocks.hasActiveEnrollmentLink.mockResolvedValue(true);

		const { hasActiveTotpEnrollmentLink } = await import("@/app/(auth)/totp");

		const result = await hasActiveTotpEnrollmentLink({ userId: "user-1" });

		expect(result).toBe(true);
		expect(mocks.hasActiveEnrollmentLink).toHaveBeenCalledWith({
			userId: "user-1",
		});
	});

	it("delegates issueEnrollmentLink to service", async () => {
		mocks.issueEnrollmentLink.mockResolvedValue(undefined);

		const { issueEnrollmentLink } = await import("@/app/(auth)/totp");

		await issueEnrollmentLink({
			userId: "user-1",
			email: "user@example.com",
		});

		expect(mocks.issueEnrollmentLink).toHaveBeenCalledWith({
			userId: "user-1",
			email: "user@example.com",
		});
	});

	it("delegates getEnrollmentState to service", async () => {
		const state = {
			userId: "user-1",
			email: "user@example.com",
			secret: "secret-123",
		};
		mocks.getEnrollmentState.mockResolvedValue(state);

		const { getEnrollmentState } = await import("@/app/(auth)/totp");

		const result = await getEnrollmentState("tok-1");

		expect(result).toEqual(state);
		expect(mocks.getEnrollmentState).toHaveBeenCalledWith("tok-1");
	});

	it("delegates finalizeEnrollment to service", async () => {
		mocks.finalizeEnrollment.mockResolvedValue({ success: true });

		const { finalizeEnrollment } = await import("@/app/(auth)/totp");

		const result = await finalizeEnrollment({
			token: "tok-1",
			password: "pass",
			totpCode: "123456",
		});

		expect(result).toEqual({ success: true });
		expect(mocks.finalizeEnrollment).toHaveBeenCalledWith({
			token: "tok-1",
			password: "pass",
			totpCode: "123456",
		});
	});

	it("delegates buildTotpUri to service", async () => {
		mocks.buildTotpUri.mockReturnValue("otpauth://totp/test");

		const { buildTotpUri } = await import("@/app/(auth)/totp");

		const uri = buildTotpUri({
			email: "user@example.com",
			secret: "secret-123",
		});

		expect(uri).toBe("otpauth://totp/test");
		expect(mocks.buildTotpUri).toHaveBeenCalledWith({
			email: "user@example.com",
			secret: "secret-123",
		});
	});

	describe("totpCodeSchema", () => {
		it("accepts a valid 6-digit code", async () => {
			const { totpCodeSchema } = await import("@/app/(auth)/totp");

			expect(totpCodeSchema.parse("123456")).toBe("123456");
		});

		it("rejects non-digit strings", async () => {
			const { totpCodeSchema } = await import("@/app/(auth)/totp");

			expect(() => totpCodeSchema.parse("abcdef")).toThrow();
		});

		it("rejects codes with wrong length", async () => {
			const { totpCodeSchema } = await import("@/app/(auth)/totp");

			expect(() => totpCodeSchema.parse("12345")).toThrow();
			expect(() => totpCodeSchema.parse("1234567")).toThrow();
		});
	});
});
