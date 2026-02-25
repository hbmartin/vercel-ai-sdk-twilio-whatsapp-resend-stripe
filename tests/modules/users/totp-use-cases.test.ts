import { describe, expect, it, vi } from "vitest";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { asUserId } from "@/modules/kernel/domain";
import type { UserRepository } from "@/modules/users/application/ports/user-repository";
import { createResetUserTotp } from "@/modules/users/application/use-cases/reset-user-totp";
import { createSetUserTotp } from "@/modules/users/application/use-cases/set-user-totp";
import { createVerifyUserTotp } from "@/modules/users/application/use-cases/verify-user-totp";

function buildUserRepository(
	overrides: Partial<UserRepository>,
): UserRepository {
	const defaults: UserRepository = {
		getByEmail: vi.fn(),
		getByPhone: vi.fn(),
		getByExternalRef: vi.fn(),
		getUsersByExternalRefs: vi.fn(),
		getById: vi.fn(),
		getCredentialsByEmail: vi.fn(),
		getCredentialsById: vi.fn(),
		resetTotp: vi.fn().mockResolvedValue(true),
		setTotp: vi.fn().mockResolvedValue(true),
		consumeTotpWindow: vi.fn().mockResolvedValue(true),
		create: vi.fn(),
		update: vi.fn(),
		updateStatusIfCurrent: vi.fn(),
		delete: vi.fn(),
		deleteByIdReturningUser: vi.fn(),
		countUsers: vi.fn(),
		listPaginated: vi.fn(),
	};
	return { ...defaults, ...overrides };
}

const fixedNow = new Date("2025-01-15T12:00:00.000Z");
const clock: Clock = { now: () => fixedNow };

describe("totp use cases", () => {
	it("setUserTotp encrypts and stores secret", async () => {
		const userRepository = buildUserRepository({});
		const setUserTotp = createSetUserTotp({
			userRepository,
			encryptSecret: (secret) => `enc:${secret}`,
		});

		const result = await setUserTotp({
			userId: asUserId("user-1"),
			secret: "SECRET",
			lastUsedAt: new Date("2025-01-01T00:00:00.000Z"),
		});

		expect(result).toBe(true);
		expect(userRepository.setTotp).toHaveBeenCalledWith({
			id: asUserId("user-1"),
			encryptedSecret: "enc:SECRET",
			lastTotpUsedAt: new Date("2025-01-01T00:00:00.000Z"),
		});
	});

	it("verifyUserTotp consumes current window when token is valid", async () => {
		const userRepository = buildUserRepository({
			getCredentialsById: vi.fn().mockResolvedValue({
				id: asUserId("user-2"),
				email: "a@example.com",
				password: "hash",
				kind: "internal",
				totpSecretEncrypted: "enc",
				isTotpEnabled: true,
				lastTotpUsedAt: null,
			}),
		});
		const verifyUserTotp = createVerifyUserTotp({
			userRepository,
			decryptSecret: () => "SECRET",
			validateTokenDelta: () => 0,
			clock,
		});

		const result = await verifyUserTotp({
			userId: asUserId("user-2"),
			token: "123456",
		});

		expect(result).toEqual({ success: true });
		expect(userRepository.consumeTotpWindow).toHaveBeenCalledWith({
			id: asUserId("user-2"),
			windowStartedAt: fixedNow,
		});
		expect(userRepository.setTotp).not.toHaveBeenCalled();
	});

	it("verifyUserTotp increments failures when token is invalid", async () => {
		const userRepository = buildUserRepository({
			getCredentialsById: vi.fn().mockResolvedValue({
				id: asUserId("user-3"),
				email: "a@example.com",
				password: "hash",
				kind: "internal",
				totpSecretEncrypted: "enc",
				isTotpEnabled: true,
				lastTotpUsedAt: null,
			}),
		});
		const verifyUserTotp = createVerifyUserTotp({
			userRepository,
			decryptSecret: () => "SECRET",
			validateTokenDelta: () => null,
			clock,
		});

		const result = await verifyUserTotp({
			userId: asUserId("user-3"),
			token: "000000",
		});

		expect(result).toEqual({ success: false, reason: "invalid_token" });
	});

	it("verifyUserTotp rejects replayed valid token in same window", async () => {
		const userRepository = buildUserRepository({
			getCredentialsById: vi.fn().mockResolvedValue({
				id: asUserId("user-replay"),
				email: "a@example.com",
				password: "hash",
				kind: "internal",
				totpSecretEncrypted: "enc",
				isTotpEnabled: true,
				lastTotpUsedAt: fixedNow,
			}),
			consumeTotpWindow: vi.fn().mockResolvedValue(false),
		});
		const verifyUserTotp = createVerifyUserTotp({
			userRepository,
			decryptSecret: () => "SECRET",
			validateTokenDelta: () => 0,
			clock,
		});

		const result = await verifyUserTotp({
			userId: asUserId("user-replay"),
			token: "123456",
		});

		expect(result).toEqual({ success: false, reason: "replayed_token" });
		expect(userRepository.consumeTotpWindow).toHaveBeenCalledWith({
			id: asUserId("user-replay"),
			windowStartedAt: fixedNow,
		});
	});

	it("rejects second valid token in same window after one successful use", async () => {
		const userRepository = buildUserRepository({
			getCredentialsById: vi.fn().mockResolvedValue({
				id: asUserId("user-replay-after-success"),
				email: "a@example.com",
				password: "hash",
				kind: "internal",
				totpSecretEncrypted: "enc",
				isTotpEnabled: true,
				lastTotpUsedAt: null,
			}),
			consumeTotpWindow: vi
				.fn()
				.mockResolvedValueOnce(true)
				.mockResolvedValueOnce(false),
		});
		const verifyUserTotp = createVerifyUserTotp({
			userRepository,
			decryptSecret: () => "SECRET",
			validateTokenDelta: () => 0,
			clock,
		});

		const firstAttempt = await verifyUserTotp({
			userId: asUserId("user-replay-after-success"),
			token: "123456",
		});
		const secondAttempt = await verifyUserTotp({
			userId: asUserId("user-replay-after-success"),
			token: "123456",
		});

		expect(firstAttempt).toEqual({ success: true });
		expect(secondAttempt).toEqual({ success: false, reason: "replayed_token" });
	});

	it("verifyUserTotp maps delta -1 to prior 30-second window", async () => {
		const userRepository = buildUserRepository({
			getCredentialsById: vi.fn().mockResolvedValue({
				id: asUserId("user-prev-window"),
				email: "a@example.com",
				password: "hash",
				kind: "internal",
				totpSecretEncrypted: "enc",
				isTotpEnabled: true,
				lastTotpUsedAt: null,
			}),
		});
		const verifyUserTotp = createVerifyUserTotp({
			userRepository,
			decryptSecret: () => "SECRET",
			validateTokenDelta: () => -1,
			clock,
		});

		const result = await verifyUserTotp({
			userId: asUserId("user-prev-window"),
			token: "123456",
		});

		expect(result).toEqual({ success: true });
		expect(userRepository.consumeTotpWindow).toHaveBeenCalledWith({
			id: asUserId("user-prev-window"),
			windowStartedAt: new Date("2025-01-15T11:59:30.000Z"),
		});
	});

	it("verifyUserTotp maps delta +1 to next 30-second window", async () => {
		const userRepository = buildUserRepository({
			getCredentialsById: vi.fn().mockResolvedValue({
				id: asUserId("user-next-window"),
				email: "a@example.com",
				password: "hash",
				kind: "internal",
				totpSecretEncrypted: "enc",
				isTotpEnabled: true,
				lastTotpUsedAt: null,
			}),
		});
		const verifyUserTotp = createVerifyUserTotp({
			userRepository,
			decryptSecret: () => "SECRET",
			validateTokenDelta: () => 1,
			clock,
		});

		const result = await verifyUserTotp({
			userId: asUserId("user-next-window"),
			token: "123456",
		});

		expect(result).toEqual({ success: true });
		expect(userRepository.consumeTotpWindow).toHaveBeenCalledWith({
			id: asUserId("user-next-window"),
			windowStartedAt: new Date("2025-01-15T12:00:30.000Z"),
		});
	});

	it("returns not configured when user credentials are missing", async () => {
		const userRepository = buildUserRepository({
			getCredentialsById: vi.fn().mockResolvedValue(null),
		});
		const verifyUserTotp = createVerifyUserTotp({
			userRepository,
			decryptSecret: () => "SECRET",
			validateTokenDelta: () => 0,
			clock,
		});

		const result = await verifyUserTotp({
			userId: asUserId("missing-user"),
			token: "123456",
		});

		expect(result).toEqual({
			success: false,
			reason: "totp_not_configured",
		});
	});

	it("returns not configured when TOTP is disabled", async () => {
		const userRepository = buildUserRepository({
			getCredentialsById: vi.fn().mockResolvedValue({
				id: asUserId("user-disabled"),
				email: "a@example.com",
				password: "hash",
				kind: "internal",
				totpSecretEncrypted: "enc",
				isTotpEnabled: false,
				lastTotpUsedAt: null,
			}),
		});
		const verifyUserTotp = createVerifyUserTotp({
			userRepository,
			decryptSecret: () => "SECRET",
			validateTokenDelta: () => 0,
			clock,
		});

		const result = await verifyUserTotp({
			userId: asUserId("user-disabled"),
			token: "123456",
		});

		expect(result).toEqual({
			success: false,
			reason: "totp_not_configured",
		});
	});

	it("returns decrypt-failed when secret decryption fails", async () => {
		const userRepository = buildUserRepository({
			getCredentialsById: vi.fn().mockResolvedValue({
				id: asUserId("user-decrypt"),
				email: "a@example.com",
				password: "hash",
				kind: "internal",
				totpSecretEncrypted: "enc",
				isTotpEnabled: true,
				lastTotpUsedAt: null,
			}),
		});
		const verifyUserTotp = createVerifyUserTotp({
			userRepository,
			decryptSecret: () => null,
			validateTokenDelta: () => 0,
			clock,
		});

		const result = await verifyUserTotp({
			userId: asUserId("user-decrypt"),
			token: "123456",
		});

		expect(result).toEqual({
			success: false,
			reason: "secret_decrypt_failed",
		});
	});

	it("resetUserTotp clears TOTP", async () => {
		const userRepository = buildUserRepository({});
		const resetUserTotp = createResetUserTotp({ userRepository });

		const result = await resetUserTotp({ userId: asUserId("user-4") });
		expect(result).toBe(true);
		expect(userRepository.resetTotp).toHaveBeenCalledWith(asUserId("user-4"));
	});
});
