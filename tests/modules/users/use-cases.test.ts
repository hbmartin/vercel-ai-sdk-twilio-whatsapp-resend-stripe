import { describe, expect, it, vi } from "vitest";
import type { NormalizedEmail } from "@/modules/kernel";
import {
	type AuthCredentials,
	asUserId,
	createAuthenticateSession,
	createCreateUser,
	createDeleteUser,
	createGetUserByEmail,
	createGetUserByExternalRef,
	createGetUserById,
	createGetUserByPhone,
	createGetUsersByExternalRefs,
	createInvalidateUserByExternalRefCache,
	createUpdateUser,
	type ExternalRef,
	type PasswordHasher,
	type User,
	type UserRepository,
} from "@/modules/users";
import {
	userByExternalRefCacheMissValue,
	userByExternalRefCachePolicy,
} from "@/modules/users/application/cache/user-by-external-ref-cache-policy";
import type { UserCacheManager } from "@/modules/users/application/cache/user-cache-invalidator";
import { buildCacheGateway } from "@/tests/modules/kernel/cache/helpers";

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
	getByExternalRef: vi.fn().mockResolvedValue(null),
	getUsersByExternalRefs: vi.fn().mockResolvedValue([]),
	getById: vi.fn().mockResolvedValue(null),
	getCredentialsByEmail: vi.fn().mockResolvedValue(null),
	getCredentialsById: vi.fn().mockResolvedValue(null),
	resetTotp: vi.fn().mockResolvedValue(false),
	setTotp: vi.fn().mockResolvedValue(false),
	consumeTotpWindow: vi.fn().mockResolvedValue(false),

	create: vi.fn().mockResolvedValue({
		id: asUserId("user-1"),
		name: "User One",
		email: "user@example.com",
		phone: "+15555550123",
		kind: "internal",
	}),
	update: vi.fn().mockResolvedValue({ outcome: "not_found" }),
	updateStatusIfCurrent: vi.fn().mockResolvedValue({ outcome: "updated" }),
	delete: vi.fn().mockResolvedValue(false),
	deleteByIdReturningUser: vi.fn().mockResolvedValue(null),
	countUsers: vi.fn().mockResolvedValue(0),
	listPaginated: vi.fn().mockResolvedValue({ users: [], total: 0 }),
	...overrides,
});

const buildPasswordHasher = (
	overrides: Partial<PasswordHasher> = {},
): PasswordHasher => ({
	hash: vi.fn().mockResolvedValue("hashed"),
	compare: vi.fn().mockResolvedValue(false),
	...overrides,
});

describe("user use cases", () => {
	it("creates a user with hashed password", async () => {
		const userRepository = buildUserRepository({
			create: vi.fn().mockResolvedValue({
				id: asUserId("user-1"),
				name: "New User",
				email: "new@example.com",
				phone: "+15555550123",
				kind: "internal",
			}),
		});
		const passwordHasher = buildPasswordHasher({
			hash: vi.fn().mockResolvedValue("hashed-pass"),
		});

		const createUser = createCreateUser({
			userRepository,
			passwordHasher,
		});

		const result = await createUser({
			name: "New User",
			email: "new@example.com" as NormalizedEmail,
			password: "secret",
			phone: "+15555550123",
		});

		expect(passwordHasher.hash).toHaveBeenCalledWith("secret");
		expect(userRepository.create).toHaveBeenCalledWith({
			kind: "internal",
			name: "New User",
			email: "new@example.com" as NormalizedEmail,
			hashedPassword: "hashed-pass",
			phone: "+15555550123",
		});
		expect(result.email).toBe("new@example.com");
	});

	it("returns user by email (cache miss)", async () => {
		const user: User = {
			id: asUserId("user-2"),
			name: "Find User",
			email: "find@example.com",
			phone: "+15555550124",
			kind: "internal",
		};
		const userRepository = buildUserRepository({
			getByEmail: vi.fn().mockResolvedValue(user),
		});
		const cacheGateway = buildCacheGateway();

		const getUserByEmail = createGetUserByEmail({
			userRepository,
			cacheGateway,
		});
		const result = await getUserByEmail({
			email: "find@example.com" as NormalizedEmail,
		});

		expect(result).toEqual(user);
		expect(cacheGateway.get).toHaveBeenCalled();
		expect(cacheGateway.set).toHaveBeenCalled();
	});

	it("returns user by email (cache hit)", async () => {
		const user: User = {
			id: asUserId("user-cached"),
			name: "Cached User",
			email: "cached@example.com",
			phone: "+15555550125",
			kind: "internal",
		};
		const userRepository = buildUserRepository();
		const cacheGateway = buildCacheGateway({
			get: vi.fn().mockResolvedValue(user),
		});

		const getUserByEmail = createGetUserByEmail({
			userRepository,
			cacheGateway,
		});
		const result = await getUserByEmail({
			email: "cached@example.com" as NormalizedEmail,
		});

		expect(result).toEqual(user);
		expect(userRepository.getByEmail).not.toHaveBeenCalled();
		expect(cacheGateway.set).not.toHaveBeenCalled();
	});

	it("returns user by phone (cache miss)", async () => {
		const user: User = {
			id: asUserId("user-3"),
			name: "Phone User",
			email: "phone@example.com",
			phone: "+15555550125",
			kind: "internal",
		};
		const userRepository = buildUserRepository({
			getByPhone: vi.fn().mockResolvedValue(user),
		});
		const cacheGateway = buildCacheGateway();

		const getUserByPhone = createGetUserByPhone({
			userRepository,
			cacheGateway,
		});
		const result = await getUserByPhone({ phone: "+15555550125" });

		expect(result).toEqual(user);
		expect(cacheGateway.get).toHaveBeenCalled();
		expect(cacheGateway.set).toHaveBeenCalled();
	});

	it("returns user by phone (cache hit)", async () => {
		const user: User = {
			id: asUserId("user-phone-cached"),
			name: "Phone Cached User",
			email: "phone-cached@example.com",
			phone: "+15555550126",
			kind: "internal",
		};
		const userRepository = buildUserRepository();
		const cacheGateway = buildCacheGateway({
			get: vi.fn().mockResolvedValue(user),
		});

		const getUserByPhone = createGetUserByPhone({
			userRepository,
			cacheGateway,
		});
		const result = await getUserByPhone({ phone: "+15555550126" });

		expect(result).toEqual(user);
		expect(userRepository.getByPhone).not.toHaveBeenCalled();
		expect(cacheGateway.set).not.toHaveBeenCalled();
	});

	it("returns user by external ref (cache miss)", async () => {
		const user: User = {
			id: asUserId("user-external-1"),
			name: "External User",
			email: "external@example.com",
			phone: "+15555550129",
			kind: "external",
			status: "active",
			externalSource: "attio",
			externalRef: "attio-1" as ExternalRef,
			lastExternalVerificationAt: new Date("2025-01-01T00:00:00.000Z"),
		};
		const userRepository = buildUserRepository({
			getByExternalRef: vi.fn().mockResolvedValue(user),
		});
		const cacheGateway = buildCacheGateway();

		const getUserByExternalRef = createGetUserByExternalRef({
			userRepository,
			cacheGateway,
		});
		const result = await getUserByExternalRef({
			externalSource: "attio",
			externalRef: "attio-1" as ExternalRef,
		});

		expect(result).toEqual(user);
		expect(cacheGateway.get).toHaveBeenCalled();
		expect(cacheGateway.set).toHaveBeenCalled();
		expect(userRepository.getByExternalRef).toHaveBeenCalledWith(
			"attio",
			"attio-1",
		);
	});

	it("returns user by external ref (cache hit)", async () => {
		const user: User = {
			id: asUserId("user-external-cached"),
			name: "External Cached",
			email: "external-cached@example.com",
			phone: "+15555550130",
			kind: "external",
			status: "active",
			externalSource: "attio",
			externalRef: "attio-2" as ExternalRef,
			lastExternalVerificationAt: new Date("2025-01-01T00:00:00.000Z"),
		};
		const userRepository = buildUserRepository();
		const cacheGateway = buildCacheGateway({
			get: vi.fn().mockResolvedValue(user),
		});

		const getUserByExternalRef = createGetUserByExternalRef({
			userRepository,
			cacheGateway,
		});
		const result = await getUserByExternalRef({
			externalSource: "attio",
			externalRef: "attio-2" as ExternalRef,
		});

		expect(result).toEqual(user);
		expect(userRepository.getByExternalRef).not.toHaveBeenCalled();
		expect(cacheGateway.set).not.toHaveBeenCalled();
	});

	it("returns null for external ref miss sentinel (cache hit)", async () => {
		const userRepository = buildUserRepository();
		const cacheGateway = buildCacheGateway({
			get: vi.fn().mockResolvedValue(userByExternalRefCacheMissValue),
		});

		const getUserByExternalRef = createGetUserByExternalRef({
			userRepository,
			cacheGateway,
		});
		const result = await getUserByExternalRef({
			externalSource: "attio",
			externalRef: "attio-missing" as ExternalRef,
		});

		expect(result).toBeNull();
		expect(userRepository.getByExternalRef).not.toHaveBeenCalled();
		expect(cacheGateway.set).not.toHaveBeenCalled();
	});

	it("invalidates cached user by external ref", async () => {
		const cacheGateway = buildCacheGateway();
		const invalidateUserByExternalRefCache =
			createInvalidateUserByExternalRefCache({ cacheGateway });

		await invalidateUserByExternalRefCache({
			externalSource: "attio",
			externalRef: "attio-1" as ExternalRef,
		});

		expect(cacheGateway.delete).toHaveBeenCalledWith(
			userByExternalRefCachePolicy,
			{
				externalSource: "attio",
				externalRef: "attio-1",
			},
		);
	});

	it("does not throw when external-ref cache invalidation fails", async () => {
		const cacheGateway = buildCacheGateway({
			delete: vi.fn().mockRejectedValue(new Error("cache unavailable")),
		});
		const invalidateUserByExternalRefCache =
			createInvalidateUserByExternalRefCache({ cacheGateway });

		await expect(
			invalidateUserByExternalRefCache({
				externalSource: "attio",
				externalRef: "attio-1" as ExternalRef,
			}),
		).resolves.toBeUndefined();
	});

	it("falls back to repository when cached external ref value is a primitive", async () => {
		const user: User = {
			id: asUserId("user-external-primitive-fallback"),
			name: "External Primitive Fallback",
			email: "external-primitive-fallback@example.com",
			phone: "+15555550139",
			kind: "external",
			status: "active",
			externalSource: "attio",
			externalRef: "attio-primitive-fallback" as ExternalRef,
			lastExternalVerificationAt: new Date("2025-01-01T00:00:00.000Z"),
		};
		const userRepository = buildUserRepository({
			getByExternalRef: vi.fn().mockResolvedValue(user),
		});
		const cacheGateway = buildCacheGateway({
			get: vi.fn().mockResolvedValue("invalid-cache-value"),
		});

		const getUserByExternalRef = createGetUserByExternalRef({
			userRepository,
			cacheGateway,
		});
		const result = await getUserByExternalRef({
			externalSource: "attio",
			externalRef: "attio-primitive-fallback" as ExternalRef,
		});

		expect(result).toEqual(user);
		expect(userRepository.getByExternalRef).toHaveBeenCalledWith(
			"attio",
			"attio-primitive-fallback",
		);
		expect(cacheGateway.set).toHaveBeenCalledWith(
			expect.any(Object),
			{
				externalSource: "attio",
				externalRef: "attio-primitive-fallback",
			},
			user,
		);
	});

	it("does not classify external users as misses when cached user has a type field", async () => {
		const userRepository = buildUserRepository();
		const cacheGateway = buildCacheGateway({
			get: vi.fn().mockResolvedValue({
				id: asUserId("user-external-with-type"),
				name: "External With Type Field",
				email: "external-with-type@example.com",
				phone: "+15555550140",
				kind: "external",
				status: "active",
				externalSource: "attio",
				externalRef: "attio-has-type" as ExternalRef,
				lastExternalVerificationAt: new Date("2025-01-01T00:00:00.000Z"),
				type: "miss",
			}),
		});

		const getUserByExternalRef = createGetUserByExternalRef({
			userRepository,
			cacheGateway,
		});
		const result = await getUserByExternalRef({
			externalSource: "attio",
			externalRef: "attio-has-type" as ExternalRef,
		});

		expect(result).toEqual({
			id: asUserId("user-external-with-type"),
			name: "External With Type Field",
			email: "external-with-type@example.com",
			phone: "+15555550140",
			kind: "external",
			status: "active",
			externalSource: "attio",
			externalRef: "attio-has-type",
			lastExternalVerificationAt: new Date("2025-01-01T00:00:00.000Z"),
		});
		expect(userRepository.getByExternalRef).not.toHaveBeenCalled();
		expect(cacheGateway.set).not.toHaveBeenCalled();
	});

	it("caches external ref misses with typed miss sentinel", async () => {
		const userRepository = buildUserRepository({
			getByExternalRef: vi.fn().mockResolvedValue(null),
		});
		const cacheGateway = buildCacheGateway();

		const getUserByExternalRef = createGetUserByExternalRef({
			userRepository,
			cacheGateway,
		});
		const result = await getUserByExternalRef({
			externalSource: "attio",
			externalRef: "attio-missing" as ExternalRef,
		});

		expect(result).toBeNull();
		expect(cacheGateway.set).toHaveBeenCalledWith(
			expect.any(Object),
			{
				externalSource: "attio",
				externalRef: "attio-missing",
			},
			userByExternalRefCacheMissValue,
		);
	});

	it("returns users by external refs with one bulk query for cache misses", async () => {
		const invitedUser: User = {
			id: asUserId("user-external-bulk"),
			name: "Bulk External",
			email: "bulk@example.com",
			phone: "+15555550131",
			kind: "external",
			status: "active",
			externalSource: "attio",
			externalRef: "attio-2" as ExternalRef,
			lastExternalVerificationAt: new Date("2025-01-01T00:00:00.000Z"),
		};
		const userRepository = buildUserRepository({
			getUsersByExternalRefs: vi.fn().mockResolvedValue([invitedUser]),
		});
		const cacheGateway = buildCacheGateway({
			get: vi
				.fn()
				.mockResolvedValueOnce({
					id: asUserId("user-external-cached-bulk"),
					name: "Cached External",
					email: "cached-bulk@example.com",
					phone: "+15555550132",
					kind: "external",
					status: "active",
					externalSource: "attio",
					externalRef: "attio-1" as ExternalRef,
					lastExternalVerificationAt: new Date("2025-01-01T00:00:00.000Z"),
				})
				.mockResolvedValueOnce(null),
		});

		const getUsersByExternalRefs = createGetUsersByExternalRefs({
			userRepository,
			cacheGateway,
		});

		const result = await getUsersByExternalRefs({
			externalSource: "attio",
			externalRefs: ["attio-1" as ExternalRef, "attio-2" as ExternalRef],
		});

		expect(
			result.map((user) =>
				user.kind === "external" ? user.externalRef : "internal",
			),
		).toEqual(["attio-1", "attio-2"]);
		expect(userRepository.getUsersByExternalRefs).toHaveBeenCalledWith(
			"attio",
			["attio-2"],
		);
		expect(cacheGateway.set).toHaveBeenCalledWith(
			expect.any(Object),
			{ externalSource: "attio", externalRef: "attio-2" },
			invitedUser,
		);
	});

	it("stores miss sentinels for unresolved external refs in batch lookup", async () => {
		const userRepository = buildUserRepository({
			getUsersByExternalRefs: vi.fn().mockResolvedValue([]),
		});
		const cacheGateway = buildCacheGateway({
			get: vi.fn().mockResolvedValue(null),
		});

		const getUsersByExternalRefs = createGetUsersByExternalRefs({
			userRepository,
			cacheGateway,
		});
		const result = await getUsersByExternalRefs({
			externalSource: "attio",
			externalRefs: [
				"attio-missing-1" as ExternalRef,
				"attio-missing-2" as ExternalRef,
			],
		});

		expect(result).toEqual([]);
		expect(userRepository.getUsersByExternalRefs).toHaveBeenCalledWith(
			"attio",
			["attio-missing-1", "attio-missing-2"],
		);
		expect(cacheGateway.set).toHaveBeenCalledWith(
			expect.any(Object),
			{
				externalSource: "attio",
				externalRef: "attio-missing-1",
			},
			userByExternalRefCacheMissValue,
		);
		expect(cacheGateway.set).toHaveBeenCalledWith(
			expect.any(Object),
			{
				externalSource: "attio",
				externalRef: "attio-missing-2",
			},
			userByExternalRefCacheMissValue,
		);
	});

	it("skips bulk db lookup when miss sentinel is already cached", async () => {
		const userRepository = buildUserRepository();
		const cacheGateway = buildCacheGateway({
			get: vi.fn().mockResolvedValue(userByExternalRefCacheMissValue),
		});

		const getUsersByExternalRefs = createGetUsersByExternalRefs({
			userRepository,
			cacheGateway,
		});
		const result = await getUsersByExternalRefs({
			externalSource: "attio",
			externalRefs: [
				"attio-missing-1" as ExternalRef,
				"attio-missing-2" as ExternalRef,
			],
		});

		expect(result).toEqual([]);
		expect(userRepository.getUsersByExternalRefs).not.toHaveBeenCalled();
		expect(cacheGateway.set).not.toHaveBeenCalled();
	});

	it("treats malformed cache values as cache misses in batch lookup", async () => {
		const loadedUser: User = {
			id: asUserId("user-external-batch-fallback"),
			name: "Batch Fallback External",
			email: "batch-fallback@example.com",
			phone: "+15555550141",
			kind: "external",
			status: "active",
			externalSource: "attio",
			externalRef: "attio-batch-fallback" as ExternalRef,
			lastExternalVerificationAt: new Date("2025-01-01T00:00:00.000Z"),
		};
		const userRepository = buildUserRepository({
			getUsersByExternalRefs: vi.fn().mockResolvedValue([loadedUser]),
		});
		const cacheGateway = buildCacheGateway({
			get: vi
				.fn()
				.mockResolvedValueOnce("invalid-cache-value")
				.mockResolvedValueOnce(userByExternalRefCacheMissValue),
		});

		const getUsersByExternalRefs = createGetUsersByExternalRefs({
			userRepository,
			cacheGateway,
		});
		const result = await getUsersByExternalRefs({
			externalSource: "attio",
			externalRefs: [
				"attio-batch-fallback" as ExternalRef,
				"attio-already-missing" as ExternalRef,
			],
		});

		expect(result).toEqual([loadedUser]);
		expect(userRepository.getUsersByExternalRefs).toHaveBeenCalledWith(
			"attio",
			["attio-batch-fallback"],
		);
		expect(cacheGateway.set).toHaveBeenCalledWith(
			expect.any(Object),
			{
				externalSource: "attio",
				externalRef: "attio-batch-fallback",
			},
			loadedUser,
		);
		expect(cacheGateway.set).toHaveBeenCalledTimes(1);
	});

	it("authenticates session when password matches", async () => {
		const credentials: AuthCredentials = {
			id: asUserId("user-auth"),
			email: "auth@example.com",
			password: "hashed-pass",
			kind: "internal",
			totpSecretEncrypted: null,
			isTotpEnabled: false,
			lastTotpUsedAt: null,
		};
		const userRepository = buildUserRepository({
			getCredentialsByEmail: vi.fn().mockResolvedValue(credentials),
		});
		const passwordHasher = buildPasswordHasher({
			compare: vi.fn().mockResolvedValue(true),
		});

		const authenticateSession = createAuthenticateSession({
			userRepository,
			passwordHasher,
			dummyPasswordHash: "dummy",
		});

		const result = await authenticateSession({
			email: "auth@example.com" as NormalizedEmail,
			password: "secret",
		});

		expect(result).toEqual({
			id: credentials.id,
			email: "auth@example.com",
			isTotpEnabled: false,
			totpSecretEncrypted: null,
		});
	});

	it("blocks external users from authentication", async () => {
		const credentials: AuthCredentials = {
			id: asUserId("user-external-auth"),
			email: "external@example.com",
			password: "hashed-pass",
			kind: "external",
			totpSecretEncrypted: null,
			isTotpEnabled: false,
			lastTotpUsedAt: null,
		};
		const userRepository = buildUserRepository({
			getCredentialsByEmail: vi.fn().mockResolvedValue(credentials),
		});
		const passwordHasher = buildPasswordHasher({
			compare: vi.fn().mockResolvedValue(true),
		});

		const authenticateSession = createAuthenticateSession({
			userRepository,
			passwordHasher,
			dummyPasswordHash: "dummy",
		});

		const result = await authenticateSession({
			email: "external@example.com" as NormalizedEmail,
			password: "secret",
		});

		expect(result).toBeNull();
		expect(passwordHasher.compare).not.toHaveBeenCalled();
	});

	it("returns null when password mismatches", async () => {
		const credentials: AuthCredentials = {
			id: asUserId("user-auth-2"),
			email: "auth2@example.com",
			password: "hashed-pass",
			kind: "internal",
			totpSecretEncrypted: null,
			isTotpEnabled: false,
			lastTotpUsedAt: null,
		};
		const userRepository = buildUserRepository({
			getCredentialsByEmail: vi.fn().mockResolvedValue(credentials),
		});
		const passwordHasher = buildPasswordHasher({
			compare: vi.fn().mockResolvedValue(false),
		});

		const authenticateSession = createAuthenticateSession({
			userRepository,
			passwordHasher,
			dummyPasswordHash: "dummy",
		});

		const result = await authenticateSession({
			email: "auth2@example.com" as NormalizedEmail,
			password: "secret",
		});

		expect(result).toBeNull();
	});

	it("uses dummy hash when user is missing", async () => {
		const userRepository = buildUserRepository({
			getCredentialsByEmail: vi.fn().mockResolvedValue(null),
		});
		const passwordHasher = buildPasswordHasher({
			compare: vi.fn().mockResolvedValue(false),
		});

		const authenticateSession = createAuthenticateSession({
			userRepository,
			passwordHasher,
			dummyPasswordHash: "dummy",
		});

		const result = await authenticateSession({
			email: "missing@example.com" as NormalizedEmail,
			password: "secret",
		});

		expect(passwordHasher.compare).toHaveBeenCalledWith("secret", "dummy");
		expect(result).toBeNull();
	});

	it("updates user successfully", async () => {
		const currentUser: User = {
			id: asUserId("user-update-1"),
			name: "Old User",
			email: "old@example.com",
			phone: "+15555550100",
			kind: "internal",
		};
		const updatedUser: User = {
			id: asUserId("user-update-1"),
			name: "Updated User",
			email: "new@example.com",
			phone: "+15555550101",
			kind: "internal",
		};
		const userRepository = buildUserRepository({
			getById: vi.fn().mockResolvedValue(currentUser),
			update: vi.fn().mockResolvedValue({
				outcome: "updated",
				previous: currentUser,
				updated: updatedUser,
			}),
		});
		const passwordHasher = buildPasswordHasher({
			hash: vi.fn().mockResolvedValue("new-hashed-pass"),
		});
		const cacheManager = buildCacheManager();

		const updateUser = createUpdateUser({
			userRepository,
			passwordHasher,
			cacheManager,
		});

		const result = await updateUser({
			id: asUserId("user-update-1"),
			email: "new@example.com" as NormalizedEmail,
			phone: "+15555550101",
			password: "newpassword",
		});

		expect(passwordHasher.hash).toHaveBeenCalledWith("newpassword");
		expect(userRepository.update).toHaveBeenCalledWith({
			id: asUserId("user-update-1"),
			name: undefined,
			email: "new@example.com",
			phone: "+15555550101",
			hashedPassword: "new-hashed-pass",
			lastExternalVerificationAt: undefined,
		});
		expect(cacheManager.invalidateUser).toHaveBeenCalledWith(currentUser);
		expect(cacheManager.setUser).toHaveBeenCalledWith(updatedUser);
		expect(result).toEqual({ user: updatedUser, externalFieldsChanged: true });
	});

	it("updates user without password change", async () => {
		const currentUser: User = {
			id: asUserId("user-update-2"),
			name: "Old User Two",
			email: "old2@example.com",
			phone: "+15555550200",
			kind: "internal",
		};
		const updatedUser: User = {
			id: asUserId("user-update-2"),
			name: "Updated User Two",
			email: "new2@example.com",
			phone: "+15555550200",
			kind: "internal",
		};
		const userRepository = buildUserRepository({
			update: vi.fn().mockResolvedValue({
				outcome: "updated",
				previous: currentUser,
				updated: updatedUser,
			}),
		});
		const passwordHasher = buildPasswordHasher();
		const cacheManager = buildCacheManager();

		const updateUser = createUpdateUser({
			userRepository,
			passwordHasher,
			cacheManager,
		});

		const result = await updateUser({
			id: asUserId("user-update-2"),
			email: "new2@example.com" as NormalizedEmail,
		});

		expect(passwordHasher.hash).not.toHaveBeenCalled();
		expect(userRepository.update).toHaveBeenCalledWith({
			id: asUserId("user-update-2"),
			name: undefined,
			email: "new2@example.com",
			phone: undefined,
			hashedPassword: undefined,
			lastExternalVerificationAt: undefined,
		});
		expect(cacheManager.invalidateUser).toHaveBeenCalledWith(currentUser);
		expect(cacheManager.setUser).toHaveBeenCalledWith(updatedUser);
		expect(result).toEqual({ user: updatedUser, externalFieldsChanged: true });
	});

	it("throws error when updating non-existent user", async () => {
		const userRepository = buildUserRepository({
			update: vi.fn().mockResolvedValue({ outcome: "not_found" }),
		});
		const passwordHasher = buildPasswordHasher();
		const cacheManager = buildCacheManager();

		const updateUser = createUpdateUser({
			userRepository,
			passwordHasher,
			cacheManager,
		});

		await expect(
			updateUser({
				id: asUserId("non-existent"),
				email: "new@example.com" as NormalizedEmail,
			}),
		).rejects.toMatchObject({
			code: "users.not_found",
			category: "not_found",
		});

		expect(userRepository.update).toHaveBeenCalled();
		expect(cacheManager.invalidateUser).not.toHaveBeenCalled();
	});

	it("throws error when update fails", async () => {
		const updateError = new Error("update failed");
		const userRepository = buildUserRepository({
			update: vi.fn().mockRejectedValue(updateError),
		});
		const passwordHasher = buildPasswordHasher();
		const cacheManager = buildCacheManager();

		const updateUser = createUpdateUser({
			userRepository,
			passwordHasher,
			cacheManager,
		});

		await expect(
			updateUser({
				id: asUserId("user-update-fail"),
				email: "new@example.com" as NormalizedEmail,
			}),
		).rejects.toThrow(updateError);

		expect(cacheManager.invalidateUser).not.toHaveBeenCalled();
	});

	it("throws forbidden error when setting password for external user", async () => {
		const externalUser: User = {
			id: asUserId("user-external-1"),
			name: "External User",
			email: "external@example.com",
			phone: "+15555550300",
			kind: "external",
			externalSource: "test-service",
			externalRef: "ext-ref-123" as ExternalRef,
			lastExternalVerificationAt: null,
		};
		const userRepository = buildUserRepository({
			getById: vi.fn().mockResolvedValue(externalUser),
		});
		const passwordHasher = buildPasswordHasher();
		const cacheManager = buildCacheManager();

		const updateUser = createUpdateUser({
			userRepository,
			passwordHasher,
			cacheManager,
		});

		await expect(
			updateUser({
				id: asUserId("user-external-1"),
				password: "should-not-be-allowed",
			}),
		).rejects.toMatchObject({
			code: "users.external_password_forbidden",
			category: "forbidden",
		});

		expect(passwordHasher.hash).not.toHaveBeenCalled();
		expect(userRepository.update).not.toHaveBeenCalled();
		expect(cacheManager.invalidateUser).not.toHaveBeenCalled();
	});

	it("throws not_found error when setting password for non-existent user", async () => {
		const userRepository = buildUserRepository({
			getById: vi.fn().mockResolvedValue(null),
		});
		const passwordHasher = buildPasswordHasher();
		const cacheManager = buildCacheManager();

		const updateUser = createUpdateUser({
			userRepository,
			passwordHasher,
			cacheManager,
		});

		await expect(
			updateUser({
				id: asUserId("non-existent"),
				password: "should-not-work",
			}),
		).rejects.toMatchObject({
			code: "users.not_found",
			category: "not_found",
		});

		expect(passwordHasher.hash).not.toHaveBeenCalled();
		expect(userRepository.update).not.toHaveBeenCalled();
	});

	it("deletes user successfully", async () => {
		const user: User = {
			id: asUserId("user-delete-1"),
			name: "Delete User",
			email: "delete@example.com",
			phone: "+15555550400",
			kind: "internal",
		};
		const userRepository = buildUserRepository({
			deleteByIdReturningUser: vi.fn().mockResolvedValue(user),
		});
		const cacheManager = buildCacheManager();

		const deleteUser = createDeleteUser({
			userRepository,
			cacheManager,
		});

		await deleteUser({ id: asUserId("user-delete-1") });

		expect(userRepository.deleteByIdReturningUser).toHaveBeenCalledWith(
			asUserId("user-delete-1"),
		);
		expect(cacheManager.invalidateUser).toHaveBeenCalledWith(user);
	});

	it("throws error when deleting non-existent user", async () => {
		const userRepository = buildUserRepository({
			deleteByIdReturningUser: vi.fn().mockResolvedValue(null),
		});
		const cacheManager = buildCacheManager();

		const deleteUser = createDeleteUser({
			userRepository,
			cacheManager,
		});

		await expect(
			deleteUser({ id: asUserId("non-existent") }),
		).rejects.toMatchObject({
			code: "users.not_found",
			category: "not_found",
		});

		expect(userRepository.deleteByIdReturningUser).toHaveBeenCalledWith(
			asUserId("non-existent"),
		);
		expect(cacheManager.invalidateUser).not.toHaveBeenCalled();
	});

	it("returns user by id when found", async () => {
		const user: User = {
			id: asUserId("user-by-id-1"),
			name: "User By Id",
			email: "user-by-id@example.com",
			phone: "+15555550500",
			kind: "internal",
		};
		const getByIdMock = vi.fn().mockResolvedValue(user);
		const userRepository = buildUserRepository({
			getById: getByIdMock,
		});

		const getUserById = createGetUserById({ userRepository });
		const result = await getUserById({ id: asUserId("user-by-id-1") });

		expect(result).toEqual(user);
		expect(getByIdMock).toHaveBeenCalledTimes(1);
		expect(getByIdMock).toHaveBeenCalledWith(asUserId("user-by-id-1"));
	});

	it("returns undefined when user not found by id", async () => {
		const getByIdMock = vi.fn().mockResolvedValue(null);
		const userRepository = buildUserRepository({
			getById: getByIdMock,
		});

		const getUserById = createGetUserById({ userRepository });
		const result = await getUserById({ id: asUserId("non-existent") });

		expect(result).toBeUndefined();
		expect(getByIdMock).toHaveBeenCalledTimes(1);
		expect(getByIdMock).toHaveBeenCalledWith(asUserId("non-existent"));
	});

	describe("externalFieldsChanged behavior", () => {
		const baseUser: User = {
			id: asUserId("user-external-fields"),
			name: "Original Name",
			email: "original@example.com",
			phone: "+15555550000",
			kind: "internal",
		};

		it("returns externalFieldsChanged: true when only name changes", async () => {
			const updatedUser: User = { ...baseUser, name: "New Name" };
			const userRepository = buildUserRepository({
				update: vi.fn().mockResolvedValue({
					outcome: "updated",
					previous: baseUser,
					updated: updatedUser,
				}),
			});
			const cacheManager = buildCacheManager();

			const updateUser = createUpdateUser({
				userRepository,
				passwordHasher: buildPasswordHasher(),
				cacheManager,
			});

			const result = await updateUser({
				id: baseUser.id,
				name: "New Name",
			});

			expect(result.externalFieldsChanged).toBe(true);
		});

		it("returns externalFieldsChanged: true when only email changes", async () => {
			const updatedUser: User = { ...baseUser, email: "new@example.com" };
			const userRepository = buildUserRepository({
				update: vi.fn().mockResolvedValue({
					outcome: "updated",
					previous: baseUser,
					updated: updatedUser,
				}),
			});
			const cacheManager = buildCacheManager();

			const updateUser = createUpdateUser({
				userRepository,
				passwordHasher: buildPasswordHasher(),
				cacheManager,
			});

			const result = await updateUser({
				id: baseUser.id,
				email: "new@example.com" as NormalizedEmail,
			});

			expect(result.externalFieldsChanged).toBe(true);
		});

		it("returns externalFieldsChanged: true when only phone changes", async () => {
			const updatedUser: User = { ...baseUser, phone: "+15555559999" };
			const userRepository = buildUserRepository({
				update: vi.fn().mockResolvedValue({
					outcome: "updated",
					previous: baseUser,
					updated: updatedUser,
				}),
			});
			const cacheManager = buildCacheManager();

			const updateUser = createUpdateUser({
				userRepository,
				passwordHasher: buildPasswordHasher(),
				cacheManager,
			});

			const result = await updateUser({
				id: baseUser.id,
				phone: "+15555559999",
			});

			expect(result.externalFieldsChanged).toBe(true);
		});

		it("returns externalFieldsChanged: true when multiple fields change", async () => {
			const updatedUser: User = {
				...baseUser,
				name: "New Name",
				email: "new@example.com",
				phone: "+15555559999",
			};
			const userRepository = buildUserRepository({
				update: vi.fn().mockResolvedValue({
					outcome: "updated",
					previous: baseUser,
					updated: updatedUser,
				}),
			});
			const cacheManager = buildCacheManager();

			const updateUser = createUpdateUser({
				userRepository,
				passwordHasher: buildPasswordHasher(),
				cacheManager,
			});

			const result = await updateUser({
				id: baseUser.id,
				name: "New Name",
				email: "new@example.com" as NormalizedEmail,
				phone: "+15555559999",
			});

			expect(result.externalFieldsChanged).toBe(true);
		});

		it("returns externalFieldsChanged: false when no external fields change", async () => {
			const internalUser: User = {
				id: asUserId("user-no-external-change"),
				name: "Same Name",
				email: "same@example.com",
				phone: "+15555550000",
				kind: "internal",
			};
			const userRepository = buildUserRepository({
				getById: vi.fn().mockResolvedValue(internalUser),
				update: vi.fn().mockResolvedValue({
					outcome: "updated",
					previous: internalUser,
					updated: internalUser,
				}),
			});
			const passwordHasher = buildPasswordHasher({
				hash: vi.fn().mockResolvedValue("new-hash"),
			});
			const cacheManager = buildCacheManager();

			const updateUser = createUpdateUser({
				userRepository,
				passwordHasher,
				cacheManager,
			});

			const result = await updateUser({
				id: internalUser.id,
				password: "new-password-only",
			});

			expect(result.externalFieldsChanged).toBe(false);
		});

		it("returns externalFieldsChanged: false when only lastExternalVerificationAt changes", async () => {
			const previousUser: User = {
				...baseUser,
				kind: "external",
				externalSource: "test-source",
				externalRef: "test-ref" as ExternalRef,
				lastExternalVerificationAt: new Date("2024-01-01"),
			};
			const updatedUser: User = {
				...previousUser,
				lastExternalVerificationAt: new Date("2024-06-01"),
			};
			const userRepository = buildUserRepository({
				update: vi.fn().mockResolvedValue({
					outcome: "updated",
					previous: previousUser,
					updated: updatedUser,
				}),
			});
			const cacheManager = buildCacheManager();

			const updateUser = createUpdateUser({
				userRepository,
				passwordHasher: buildPasswordHasher(),
				cacheManager,
			});

			const result = await updateUser({
				id: baseUser.id,
				lastExternalVerificationAt: new Date("2024-06-01"),
			});

			expect(result.externalFieldsChanged).toBe(false);
		});
	});
});
