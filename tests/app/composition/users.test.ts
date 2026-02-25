import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PaymentLinkProvider } from "@/modules/users";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => {
	const createUserUseCases = vi.fn(() => ({
		completeOnboarding: vi.fn(),
	}));

	return {
		createUserUseCases,
		createUserRepository: vi.fn(() => ({})),
		createPasswordHasher: vi.fn(() => ({})),
		createCacheGateway: vi.fn(() => ({
			get: vi.fn(),
			set: vi.fn(),
			delete: vi.fn(),
		})),
		getDummyPasswordHash: vi.fn(() => "dummy-hash"),
		validateTotpTokenDelta: vi.fn(() => 0),
		encryptTotpSecret: vi.fn((secret: string) => `enc:${secret}`),
		decryptTotpSecret: vi.fn(() => "decrypted"),
		getDefaultClock: vi.fn(() => ({
			now: () => new Date("2026-01-01T00:00:00.000Z"),
		})),
		getObservability: vi.fn(() => ({
			createLogger: vi.fn(() => ({
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			})),
		})),
	};
});

vi.mock("@/modules/users", () => ({
	createUserUseCases: mocks.createUserUseCases,
}));

vi.mock(
	"@/modules/users/infrastructure/drizzle/user-repository-drizzle",
	() => ({
		createUserRepository: mocks.createUserRepository,
	}),
);

vi.mock("@/modules/users/infrastructure/password-hasher-bcrypt", () => ({
	createPasswordHasher: mocks.createPasswordHasher,
}));

vi.mock("@/modules/kernel/infrastructure/cache", () => ({
	createCacheGateway: mocks.createCacheGateway,
}));

vi.mock("@/modules/users/infrastructure/dummy-password", () => ({
	getDummyPasswordHash: mocks.getDummyPasswordHash,
}));

vi.mock("@/modules/users/infrastructure/totp/totp-authenticator", () => ({
	validateTotpTokenDelta: mocks.validateTotpTokenDelta,
}));

vi.mock("@/modules/users/infrastructure/totp/totp-crypto", () => ({
	encryptTotpSecret: mocks.encryptTotpSecret,
	decryptTotpSecret: mocks.decryptTotpSecret,
}));

vi.mock("@/app/composition/clock", () => ({
	getDefaultClock: mocks.getDefaultClock,
}));

vi.mock("@/app/composition/observability", () => ({
	getObservability: mocks.getObservability,
}));

function getComposedPaymentLinkProvider(): PaymentLinkProvider | undefined {
	const dependencies = mocks.createUserUseCases.mock.calls.at(-1)?.[0] as
		| { paymentLinkProvider?: PaymentLinkProvider }
		| undefined;
	return dependencies?.paymentLinkProvider;
}

describe("app/composition/users", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
	});

	it("does not compose a default paymentLinkProvider", async () => {
		const { getUserUseCases } = await import("@/app/composition/users");
		getUserUseCases();

		expect(getComposedPaymentLinkProvider()).toBeUndefined();
	});

	it("passes through paymentLinkProvider override", async () => {
		const paymentLinkProvider: PaymentLinkProvider = {
			fetchPaymentLinkUrl: vi.fn().mockResolvedValue({
				status: "success" as const,
				url: "https://example.com/provider",
			}),
		};

		const { getUserUseCases } = await import("@/app/composition/users");
		getUserUseCases({ paymentLinkProvider });

		expect(getComposedPaymentLinkProvider()).toBe(paymentLinkProvider);
	});
});
