import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
	credentials: vi.fn(),
	nextAuth: vi.fn(),
	verifyUserTotp: vi.fn(),
	getPendingTotpState: vi.fn(),
	clearPendingTotpState: vi.fn(),
	getTotpLockoutStatus: vi.fn(),
	registerTotpFailure: vi.fn(),
	clearTotpFailures: vi.fn(),
	asUserId: vi.fn((value: string) => value),
	logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock("next-auth/providers/credentials", () => ({
	default: mocks.credentials,
}));

vi.mock("next-auth", () => ({
	default: mocks.nextAuth,
}));

vi.mock("@/app/composition/users", () => ({
	getUserUseCases: vi.fn(() => ({
		verifyUserTotp: mocks.verifyUserTotp,
	})),
}));

vi.mock("@/app/composition/auth-lockout", () => ({
	getAuthLockoutService: vi.fn(() => ({
		getTotpLockoutStatus: mocks.getTotpLockoutStatus,
		registerTotpFailure: mocks.registerTotpFailure,
		clearTotpFailures: mocks.clearTotpFailures,
	})),
}));

vi.mock("@/app/(auth)/totp", () => ({
	getPendingTotpState: mocks.getPendingTotpState,
	clearPendingTotpState: mocks.clearPendingTotpState,
	totpCodeSchema: z.string().regex(/^\d{6}$/),
}));

vi.mock("@/modules/kernel/domain", () => ({
	asUserId: mocks.asUserId,
}));

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: () => mocks.logger,
}));

vi.mock("@/app/(auth)/auth-kind", () => ({
	parseAuthTokenPayload: vi.fn(() => ({})),
}));

function setupNextAuthMocks(): void {
	mocks.credentials.mockImplementation((config: unknown) => config);
	mocks.nextAuth.mockImplementation(() => ({
		handlers: { GET: vi.fn(), POST: vi.fn() },
		auth: vi.fn(),
		signIn: vi.fn(),
		signOut: vi.fn(),
	}));
}

async function loadAuthorize() {
	await import("@/app/(auth)/auth");
	const credentialsOptions = mocks.credentials.mock.calls[0]?.[0];
	if (
		typeof credentialsOptions !== "object" ||
		credentialsOptions === null ||
		!("authorize" in credentialsOptions)
	) {
		throw new Error("Expected credentials authorize callback");
	}
	return credentialsOptions.authorize;
}

function createAuthRequest(withIp = true): Request {
	const headers = withIp
		? new Headers({ "x-forwarded-for": "203.0.113.10, 198.51.100.1" })
		: new Headers();
	return new Request("https://example.com/login", { headers });
}

describe("app/(auth)/auth credentials authorize", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
		setupNextAuthMocks();
		mocks.getPendingTotpState.mockResolvedValue({
			token: "pending-token",
			userId: "user-1",
			email: "user@example.com",
		});
		mocks.getTotpLockoutStatus.mockResolvedValue({
			state: "unlocked",
			remainingAttempts: 3,
		});
		mocks.verifyUserTotp.mockResolvedValue({ success: true });
		mocks.registerTotpFailure.mockResolvedValue({
			state: "unlocked",
			remainingAttempts: 2,
		});
		mocks.clearPendingTotpState.mockResolvedValue(undefined);
		mocks.clearTotpFailures.mockResolvedValue(undefined);
	});

	it("returns null when TOTP lockout is active", async () => {
		mocks.getTotpLockoutStatus.mockResolvedValue({
			state: "locked",
			remainingAttempts: 0,
			retryAfterSeconds: 120,
		});
		const authorize = await loadAuthorize();

		const result = await authorize({ totpCode: "123456" }, createAuthRequest());

		expect(result).toBeNull();
		expect(mocks.verifyUserTotp).not.toHaveBeenCalled();
		expect(mocks.registerTotpFailure).not.toHaveBeenCalled();
		expect(mocks.getTotpLockoutStatus).toHaveBeenCalledWith({
			userId: "user-1",
			ipAddress: "203.0.113.10",
		});
	});

	it("registers a failed TOTP attempt when verification fails", async () => {
		mocks.verifyUserTotp.mockResolvedValue({
			success: false,
			reason: "invalid_token",
		});
		const authorize = await loadAuthorize();

		const result = await authorize({ totpCode: "123456" }, createAuthRequest());

		expect(result).toBeNull();
		expect(mocks.registerTotpFailure).toHaveBeenCalledWith({
			userId: "user-1",
			ipAddress: "203.0.113.10",
			email: "user@example.com",
		});
	});

	it("clears pending state and lockout counters on successful verification", async () => {
		const authorize = await loadAuthorize();

		const result = await authorize({ totpCode: "123456" }, createAuthRequest());

		expect(result).toEqual({
			id: "user-1",
			email: "user@example.com",
			kind: "internal",
		});
		expect(mocks.clearPendingTotpState).toHaveBeenCalledWith({
			token: "pending-token",
		});
		expect(mocks.clearTotpFailures).toHaveBeenCalledWith({
			userId: "user-1",
			ipAddress: "203.0.113.10",
		});
	});

	it("returns null when TOTP payload is invalid", async () => {
		const authorize = await loadAuthorize();

		const result = await authorize({ totpCode: "bad" }, createAuthRequest());

		expect(result).toBeNull();
		expect(mocks.getPendingTotpState).not.toHaveBeenCalled();
	});

	it("falls back to user-only lockout when request ip is unavailable", async () => {
		const authorize = await loadAuthorize();

		await authorize({ totpCode: "123456" }, createAuthRequest(false));

		expect(mocks.getTotpLockoutStatus).toHaveBeenCalledWith({
			userId: "user-1",
			ipAddress: undefined,
		});
	});
});
