import { describe, expect, it, vi } from "vitest";
import type {
	ExternalUserAuthority,
	ExternalUserAuthorityUser,
} from "@/modules/external-users";
import { createResolveUserByPhone } from "@/modules/external-users";
import { normalizedEmailSchema } from "@/modules/kernel";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { AppError, asUserId } from "@/modules/kernel/domain";
import { toE164PhoneNumber } from "@/modules/kernel/domain/phone";
import type { ExternalRef, User } from "@/modules/users";
import { DuplicateUserError, externalServiceIdSchema } from "@/modules/users";
import type { UserCacheManager } from "@/modules/users/application/cache/user-cache-invalidator";
import type { UserRepository } from "@/modules/users/application/ports/user-repository";

const buildClock = (now: Date): Clock => ({
	now: () => now,
});

const buildCacheManager = (
	overrides: Partial<UserCacheManager> = {},
): UserCacheManager => ({
	invalidateUser: vi.fn().mockResolvedValue(undefined),
	setUser: vi.fn().mockResolvedValue(undefined),
	...overrides,
});

const buildUserRepository = (
	overrides: Partial<UserRepository> = {},
): UserRepository => ({
	getByEmail: vi.fn().mockResolvedValue(null),
	getByPhone: vi.fn().mockResolvedValue(null),
	getById: vi.fn().mockResolvedValue(null),
	getCredentialsByEmail: vi.fn().mockResolvedValue(null),
	create: vi.fn().mockResolvedValue({
		id: asUserId("user-1"),
		name: "External User",
		email: normalizedEmailSchema.parse("external@example.com"),
		phone: toE164PhoneNumber("+15555550123"),
		kind: "external",
		externalSource: externalServiceIdSchema.parse("partner-service"),
		externalRef: "external-1" as ExternalRef,
		lastExternalVerificationAt: new Date("2024-01-01T00:00:00.000Z"),
	}),
	update: vi.fn().mockResolvedValue({ outcome: "not_found" }),
	updateStatusIfCurrent: vi.fn().mockResolvedValue({ outcome: "updated" }),
	delete: vi.fn().mockResolvedValue(false),
	deleteByIdReturningUser: vi.fn().mockResolvedValue(null),
	countUsers: vi.fn().mockResolvedValue(0),
	listPaginated: vi.fn().mockResolvedValue({ users: [], total: 0 }),
	...overrides,
});

const buildExternalAuthority = (
	overrides: Partial<ExternalUserAuthority> = {},
): ExternalUserAuthority => ({
	authorizeAndGetUser: vi.fn().mockResolvedValue({ outcome: "unauthorized" }),
	updateUser: vi.fn().mockResolvedValue(undefined),
	updateInviteStatus: vi.fn().mockResolvedValue(undefined),
	listUsers: vi
		.fn()
		.mockResolvedValue({ items: [], hasMore: false, nextOffset: 0, total: 0 }),
	getFilterListOptions: vi.fn().mockResolvedValue(undefined),
	...overrides,
});

describe("resolveUserByPhone", () => {
	describe("database resolution (no cache reads)", () => {
		it("always queries database, not cache", async () => {
			const now = new Date("2024-01-02T00:00:00.000Z");
			const existingUser: User = {
				id: asUserId("user-1"),
				name: "External User",
				email: normalizedEmailSchema.parse("external@example.com"),
				phone: toE164PhoneNumber("+15555550123"),
				kind: "external",
				externalSource: externalServiceIdSchema.parse("partner-service"),
				externalRef: "external-1" as ExternalRef,
				lastExternalVerificationAt: now,
			};
			const userRepository = buildUserRepository({
				getByPhone: vi.fn().mockResolvedValue(existingUser),
			});
			const cacheManager = buildCacheManager();
			const externalUserAuthority = buildExternalAuthority();

			const resolveUserByPhone = createResolveUserByPhone({
				userRepository,
				cacheManager,
				externalUserAuthority,
				clock: buildClock(now),
				verificationWindowHours: 24,
			});

			await resolveUserByPhone({ phone: existingUser.phone });

			expect(userRepository.getByPhone).toHaveBeenCalledWith(
				existingUser.phone,
			);
		});
	});

	describe("internal user resolution", () => {
		it("returns existing internal user without calling authority", async () => {
			const now = new Date("2024-01-02T00:00:00.000Z");
			const internalUser: User = {
				id: asUserId("user-internal-1"),
				name: "Internal User",
				email: normalizedEmailSchema.parse("internal@example.com"),
				phone: toE164PhoneNumber("+15555550199"),
				kind: "internal",
			};
			const userRepository = buildUserRepository({
				getByPhone: vi.fn().mockResolvedValue(internalUser),
			});
			const cacheManager = buildCacheManager();
			const authorizeAndGetUser = vi.fn();
			const externalUserAuthority = buildExternalAuthority({
				authorizeAndGetUser,
			});

			const resolveUserByPhone = createResolveUserByPhone({
				userRepository,
				cacheManager,
				externalUserAuthority,
				clock: buildClock(now),
				verificationWindowHours: 24,
			});

			const result = await resolveUserByPhone({ phone: internalUser.phone });

			expect(result).toEqual(internalUser);
			expect(authorizeAndGetUser).not.toHaveBeenCalled();
			expect(userRepository.update).not.toHaveBeenCalled();
			expect(cacheManager.invalidateUser).not.toHaveBeenCalled();
		});
	});

	describe("provisioning", () => {
		it("provisions external user via DB when authorized", async () => {
			const now = new Date("2024-01-02T00:00:00.000Z");
			const authorityUser: ExternalUserAuthorityUser = {
				name: "External User",
				email: normalizedEmailSchema.parse("external@example.com"),
				phone: toE164PhoneNumber("+15555550123"),
				externalSource: externalServiceIdSchema.parse("partner-service"),
				externalRef: "external-1" as ExternalRef,
			};
			const userRepository = buildUserRepository({
				getByPhone: vi.fn().mockResolvedValue(null),
				create: vi.fn().mockResolvedValue({
					id: asUserId("user-1"),
					name: authorityUser.name,
					email: authorityUser.email,
					phone: authorityUser.phone,
					kind: "external",
					externalSource: authorityUser.externalSource,
					externalRef: authorityUser.externalRef,
					lastExternalVerificationAt: now,
				}),
			});
			const cacheManager = buildCacheManager();
			const externalUserAuthority = buildExternalAuthority({
				authorizeAndGetUser: vi.fn().mockResolvedValue({
					outcome: "authorized",
					user: authorityUser,
				}),
			});

			const resolveUserByPhone = createResolveUserByPhone({
				userRepository,
				cacheManager,
				externalUserAuthority,
				clock: buildClock(now),
				verificationWindowHours: 24,
			});

			const result = await resolveUserByPhone({
				phone: authorityUser.phone,
			});

			expect(userRepository.create).toHaveBeenCalledWith({
				kind: "external",
				email: authorityUser.email,
				name: authorityUser.name,
				phone: authorityUser.phone,
				externalSource: authorityUser.externalSource,
				externalRef: authorityUser.externalRef,
				lastExternalVerificationAt: now,
			});
			expect(cacheManager.setUser).toHaveBeenCalled();
			expect(result).not.toBeNull();
		});

		it("handles race condition by re-reading existing user on duplicate error", async () => {
			const now = new Date("2024-01-02T00:00:00.000Z");
			const authorityUser: ExternalUserAuthorityUser = {
				name: "External User",
				email: normalizedEmailSchema.parse("external@example.com"),
				phone: toE164PhoneNumber("+15555550123"),
				externalSource: externalServiceIdSchema.parse("partner-service"),
				externalRef: "external-1" as ExternalRef,
			};
			const existingUser: User = {
				id: asUserId("user-1"),
				name: authorityUser.name,
				email: authorityUser.email,
				phone: authorityUser.phone,
				kind: "external",
				externalSource: authorityUser.externalSource,
				externalRef: authorityUser.externalRef,
				lastExternalVerificationAt: now,
			};
			const getByPhone = vi
				.fn()
				.mockResolvedValueOnce(null)
				.mockResolvedValueOnce(existingUser);
			const userRepository = buildUserRepository({
				getByPhone,
				create: vi
					.fn()
					.mockRejectedValue(
						new DuplicateUserError({ phone: authorityUser.phone }),
					),
			});
			const cacheManager = buildCacheManager();
			const externalUserAuthority = buildExternalAuthority({
				authorizeAndGetUser: vi.fn().mockResolvedValue({
					outcome: "authorized",
					user: authorityUser,
				}),
			});

			const resolveUserByPhone = createResolveUserByPhone({
				userRepository,
				cacheManager,
				externalUserAuthority,
				clock: buildClock(now),
				verificationWindowHours: 24,
			});

			const result = await resolveUserByPhone({
				phone: authorityUser.phone,
			});

			expect(getByPhone).toHaveBeenCalledTimes(2);
			expect(result).toEqual(existingUser);
		});

		it("sets cache after provisioning new user", async () => {
			const now = new Date("2024-01-02T00:00:00.000Z");
			const authorityUser: ExternalUserAuthorityUser = {
				name: "External User",
				email: normalizedEmailSchema.parse("external@example.com"),
				phone: toE164PhoneNumber("+15555550123"),
				externalSource: externalServiceIdSchema.parse("partner-service"),
				externalRef: "external-1" as ExternalRef,
			};
			const createdUser: User = {
				id: asUserId("user-1"),
				name: authorityUser.name,
				email: authorityUser.email,
				phone: authorityUser.phone,
				kind: "external",
				externalSource: authorityUser.externalSource,
				externalRef: authorityUser.externalRef,
				lastExternalVerificationAt: now,
			};
			const userRepository = buildUserRepository({
				getByPhone: vi.fn().mockResolvedValue(null),
				create: vi.fn().mockResolvedValue(createdUser),
			});
			const cacheManager = buildCacheManager();
			const externalUserAuthority = buildExternalAuthority({
				authorizeAndGetUser: vi.fn().mockResolvedValue({
					outcome: "authorized",
					user: authorityUser,
				}),
			});

			const resolveUserByPhone = createResolveUserByPhone({
				userRepository,
				cacheManager,
				externalUserAuthority,
				clock: buildClock(now),
				verificationWindowHours: 24,
			});

			await resolveUserByPhone({ phone: authorityUser.phone });

			expect(cacheManager.setUser).toHaveBeenCalledWith(createdUser);
		});
	});

	describe("reverification", () => {
		it("returns existing external user without authority call when not stale", async () => {
			const now = new Date("2024-01-02T12:00:00.000Z");
			const lastVerified = new Date("2024-01-02T00:00:00.000Z");
			const existingUser: User = {
				id: asUserId("user-fresh-1"),
				name: "Fresh External User",
				email: normalizedEmailSchema.parse("fresh@example.com"),
				phone: toE164PhoneNumber("+15555550177"),
				kind: "external",
				externalSource: externalServiceIdSchema.parse("partner-service"),
				externalRef: "fresh-ref-1" as ExternalRef,
				lastExternalVerificationAt: lastVerified,
			};
			const userRepository = buildUserRepository({
				getByPhone: vi.fn().mockResolvedValue(existingUser),
			});
			const cacheManager = buildCacheManager();
			const authorizeAndGetUser = vi.fn();
			const externalUserAuthority = buildExternalAuthority({
				authorizeAndGetUser,
			});

			const resolveUserByPhone = createResolveUserByPhone({
				userRepository,
				cacheManager,
				externalUserAuthority,
				clock: buildClock(now),
				verificationWindowHours: 24,
			});

			const result = await resolveUserByPhone({ phone: existingUser.phone });

			expect(result).toEqual(existingUser);
			expect(authorizeAndGetUser).not.toHaveBeenCalled();
			expect(userRepository.update).not.toHaveBeenCalled();
			expect(cacheManager.invalidateUser).not.toHaveBeenCalled();
		});

		it("returns null when stale external user is unauthorized", async () => {
			const now = new Date("2024-01-03T00:00:00.000Z");
			const existingUser: User = {
				id: asUserId("user-stale-unauth-1"),
				name: "Stale External User",
				email: normalizedEmailSchema.parse("stale@example.com"),
				phone: toE164PhoneNumber("+15555550188"),
				kind: "external",
				externalSource: externalServiceIdSchema.parse("partner-service"),
				externalRef: "stale-ref-1" as ExternalRef,
				lastExternalVerificationAt: new Date("2024-01-01T00:00:00.000Z"),
			};
			const userRepository = buildUserRepository({
				getByPhone: vi.fn().mockResolvedValue(existingUser),
			});
			const cacheManager = buildCacheManager();
			const externalUserAuthority = buildExternalAuthority({
				authorizeAndGetUser: vi
					.fn()
					.mockResolvedValue({ outcome: "unauthorized" }),
			});

			const resolveUserByPhone = createResolveUserByPhone({
				userRepository,
				cacheManager,
				externalUserAuthority,
				clock: buildClock(now),
				verificationWindowHours: 24,
			});

			const result = await resolveUserByPhone({ phone: existingUser.phone });

			expect(result).toBeNull();
			expect(userRepository.update).not.toHaveBeenCalled();
			expect(cacheManager.invalidateUser).not.toHaveBeenCalled();
		});

		it("returns existing external user from DB when authority is unavailable", async () => {
			const now = new Date("2024-01-03T00:00:00.000Z");
			const existingUser: User = {
				id: asUserId("user-1"),
				name: "External User",
				email: normalizedEmailSchema.parse("external@example.com"),
				phone: toE164PhoneNumber("+15555550123"),
				kind: "external",
				externalSource: externalServiceIdSchema.parse("partner-service"),
				externalRef: "external-1" as ExternalRef,
				lastExternalVerificationAt: new Date("2024-01-01T00:00:00.000Z"),
			};
			const userRepository = buildUserRepository({
				getByPhone: vi.fn().mockResolvedValue(existingUser),
			});
			const cacheManager = buildCacheManager();
			const externalUserAuthority = buildExternalAuthority({
				authorizeAndGetUser: vi.fn().mockRejectedValue(
					new AppError({
						code: "system:unavailable",
						message: "Service unavailable",
						category: "system",
					}),
				),
			});

			const resolveUserByPhone = createResolveUserByPhone({
				userRepository,
				cacheManager,
				externalUserAuthority,
				clock: buildClock(now),
				verificationWindowHours: 24,
			});

			const result = await resolveUserByPhone({
				phone: existingUser.phone,
			});

			expect(result).toEqual(existingUser);
			expect(userRepository.update).not.toHaveBeenCalled();
		});

		it("rejects when external identity mismatches during verification", async () => {
			const now = new Date("2024-01-03T00:00:00.000Z");
			const existingUser: User = {
				id: asUserId("user-1"),
				name: "External User",
				email: normalizedEmailSchema.parse("external@example.com"),
				phone: toE164PhoneNumber("+15555550123"),
				kind: "external",
				externalSource: externalServiceIdSchema.parse("partner-service"),
				externalRef: "external-1" as ExternalRef,
				lastExternalVerificationAt: new Date("2024-01-01T00:00:00.000Z"),
			};
			const userRepository = buildUserRepository({
				getByPhone: vi.fn().mockResolvedValue(existingUser),
			});
			const cacheManager = buildCacheManager();
			const externalUserAuthority = buildExternalAuthority({
				authorizeAndGetUser: vi.fn().mockResolvedValue({
					outcome: "authorized",
					user: {
						name: existingUser.name,
						email: existingUser.email,
						phone: existingUser.phone,
						externalSource: externalServiceIdSchema.parse("partner-service"),
						externalRef: "mismatched" as ExternalRef,
					},
				}),
			});

			const resolveUserByPhone = createResolveUserByPhone({
				userRepository,
				cacheManager,
				externalUserAuthority,
				clock: buildClock(now),
				verificationWindowHours: 24,
			});

			await expect(
				resolveUserByPhone({ phone: existingUser.phone }),
			).rejects.toMatchObject({
				code: "external_users.identity_mismatch",
				category: "conflict",
			});
		});

		it("re-provisions user when deleted during reverification", async () => {
			const now = new Date("2024-01-03T00:00:00.000Z");
			const existingUser: User = {
				id: asUserId("user-1"),
				name: "External User",
				email: normalizedEmailSchema.parse("external@example.com"),
				phone: toE164PhoneNumber("+15555550123"),
				kind: "external",
				externalSource: externalServiceIdSchema.parse("partner-service"),
				externalRef: "external-1" as ExternalRef,
				lastExternalVerificationAt: new Date("2024-01-01T00:00:00.000Z"),
			};
			const reProvisionedUser: User = {
				id: asUserId("user-2"),
				name: "External User",
				email: normalizedEmailSchema.parse("external@example.com"),
				phone: toE164PhoneNumber("+15555550123"),
				kind: "external",
				externalSource: externalServiceIdSchema.parse("partner-service"),
				externalRef: "external-1" as ExternalRef,
				lastExternalVerificationAt: now,
			};
			const userRepository = buildUserRepository({
				getByPhone: vi.fn().mockResolvedValue(existingUser),
				update: vi.fn().mockResolvedValue({ outcome: "not_found" }),
				create: vi.fn().mockResolvedValue(reProvisionedUser),
			});
			const cacheManager = buildCacheManager();
			const externalUserAuthority = buildExternalAuthority({
				authorizeAndGetUser: vi.fn().mockResolvedValue({
					outcome: "authorized",
					user: {
						name: existingUser.name,
						email: existingUser.email,
						phone: existingUser.phone,
						externalSource: existingUser.externalSource,
						externalRef: existingUser.externalRef,
					},
				}),
			});

			const resolveUserByPhone = createResolveUserByPhone({
				userRepository,
				cacheManager,
				externalUserAuthority,
				clock: buildClock(now),
				verificationWindowHours: 24,
			});

			const result = await resolveUserByPhone({
				phone: existingUser.phone,
			});

			expect(userRepository.update).toHaveBeenCalled();
			expect(userRepository.create).toHaveBeenCalledWith({
				kind: "external",
				email: existingUser.email,
				name: existingUser.name,
				phone: existingUser.phone,
				externalSource: existingUser.externalSource,
				externalRef: existingUser.externalRef,
				lastExternalVerificationAt: now,
			});
			expect(cacheManager.setUser).toHaveBeenCalledWith(reProvisionedUser);
			expect(result).toEqual(reProvisionedUser);
		});

		it("invalidates and sets cache after refreshing user", async () => {
			const now = new Date("2024-01-03T00:00:00.000Z");
			const existingUser: User = {
				id: asUserId("user-1"),
				name: "External User",
				email: normalizedEmailSchema.parse("external@example.com"),
				phone: toE164PhoneNumber("+15555550123"),
				kind: "external",
				externalSource: externalServiceIdSchema.parse("partner-service"),
				externalRef: "external-1" as ExternalRef,
				lastExternalVerificationAt: new Date("2024-01-01T00:00:00.000Z"),
			};
			const updatedUser: User = {
				...existingUser,
				name: "Updated Name",
				lastExternalVerificationAt: now,
			};
			const userRepository = buildUserRepository({
				getByPhone: vi.fn().mockResolvedValue(existingUser),
				update: vi.fn().mockResolvedValue({
					outcome: "updated",
					previous: existingUser,
					updated: updatedUser,
				}),
			});
			const cacheManager = buildCacheManager();
			const externalUserAuthority = buildExternalAuthority({
				authorizeAndGetUser: vi.fn().mockResolvedValue({
					outcome: "authorized",
					user: {
						name: "Updated Name",
						email: existingUser.email,
						phone: existingUser.phone,
						externalSource: existingUser.externalSource,
						externalRef: existingUser.externalRef,
					},
				}),
			});

			const resolveUserByPhone = createResolveUserByPhone({
				userRepository,
				cacheManager,
				externalUserAuthority,
				clock: buildClock(now),
				verificationWindowHours: 24,
			});

			await resolveUserByPhone({ phone: existingUser.phone });

			expect(cacheManager.invalidateUser).toHaveBeenCalledWith(existingUser);
			expect(cacheManager.setUser).toHaveBeenCalledWith(updatedUser);
		});
	});
});
