import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { UserRepository } from "@/modules/users/application/ports/user-repository";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => {
	const mockUserRepository: UserRepository = {
		getByEmail: vi.fn(),
		getByPhone: vi.fn(),
		getByExternalRef: vi.fn(),
		getUsersByExternalRefs: vi.fn(),
		getById: vi.fn(),
		getCredentialsByEmail: vi.fn(),
		create: vi.fn(),
		update: vi.fn(),
		updateStatusIfCurrent: vi.fn(),
		delete: vi.fn(),
		deleteByIdReturningUser: vi.fn(),
		countUsers: vi.fn(),
		listPaginated: vi.fn(),
	};

	const mockCacheGateway: CacheGateway = {
		get: vi.fn(),
		set: vi.fn(),
		delete: vi.fn(),
	};

	return {
		createUserRepository: vi.fn(() => mockUserRepository),
		createCacheGateway: vi.fn(() => mockCacheGateway),
		mockUserRepository,
		mockCacheGateway,
	};
});

vi.mock(
	"@/modules/users/infrastructure/drizzle/user-repository-drizzle",
	() => ({
		createUserRepository: mocks.createUserRepository,
	}),
);

vi.mock("@/modules/kernel/infrastructure/cache", () => ({
	createCacheGateway: mocks.createCacheGateway,
}));

describe("get-user-by-phone composition", () => {
	beforeEach(() => {
		vi.resetModules();
		mocks.createUserRepository.mockClear();
		mocks.createCacheGateway.mockClear();
	});

	describe("createGetUserByPhoneWithDefaults", () => {
		it("returns a fully wired getUserByPhone function using default dependencies", async () => {
			const { getGetUserByPhone } = await import(
				"@/app/composition/users/get-user-by-phone"
			);

			const getUserByPhone = getGetUserByPhone();

			expect(mocks.createUserRepository).toHaveBeenCalledTimes(1);
			expect(mocks.createCacheGateway).toHaveBeenCalledTimes(1);
			expect(typeof getUserByPhone).toBe("function");
		});

		it("wires the created dependencies into the use case", async () => {
			const { getGetUserByPhone } = await import(
				"@/app/composition/users/get-user-by-phone"
			);

			const getUserByPhone = getGetUserByPhone();

			expect(mocks.createUserRepository).toHaveBeenCalled();
			expect(mocks.createCacheGateway).toHaveBeenCalled();
			expect(getUserByPhone).toBeDefined();
		});
	});

	describe("getGetUserByPhone with overrides", () => {
		it("uses provided userRepository override instead of default", async () => {
			const { getGetUserByPhone } = await import(
				"@/app/composition/users/get-user-by-phone"
			);

			const overrideUserRepository: UserRepository = {
				getByEmail: vi.fn(),
				getByPhone: vi.fn(),
				getByExternalRef: vi.fn(),
				getUsersByExternalRefs: vi.fn(),
				getById: vi.fn(),
				getCredentialsByEmail: vi.fn(),
				create: vi.fn(),
				update: vi.fn(),
				delete: vi.fn(),
				deleteByIdReturningUser: vi.fn(),
				countUsers: vi.fn(),
				listPaginated: vi.fn(),
			};

			getGetUserByPhone({ userRepository: overrideUserRepository });

			expect(mocks.createUserRepository).not.toHaveBeenCalled();
			expect(mocks.createCacheGateway).toHaveBeenCalledTimes(1);
		});

		it("uses provided cacheGateway override instead of default", async () => {
			const { getGetUserByPhone } = await import(
				"@/app/composition/users/get-user-by-phone"
			);

			const overrideCacheGateway: CacheGateway = {
				get: vi.fn(),
				set: vi.fn(),
				delete: vi.fn(),
			};

			getGetUserByPhone({ cacheGateway: overrideCacheGateway });

			expect(mocks.createUserRepository).toHaveBeenCalledTimes(1);
			expect(mocks.createCacheGateway).not.toHaveBeenCalled();
		});

		it("uses all provided overrides instead of defaults", async () => {
			const { getGetUserByPhone } = await import(
				"@/app/composition/users/get-user-by-phone"
			);

			const overrideUserRepository: UserRepository = {
				getByEmail: vi.fn(),
				getByPhone: vi.fn(),
				getByExternalRef: vi.fn(),
				getUsersByExternalRefs: vi.fn(),
				getById: vi.fn(),
				getCredentialsByEmail: vi.fn(),
				create: vi.fn(),
				update: vi.fn(),
				delete: vi.fn(),
				deleteByIdReturningUser: vi.fn(),
				countUsers: vi.fn(),
				listPaginated: vi.fn(),
			};

			const overrideCacheGateway: CacheGateway = {
				get: vi.fn(),
				set: vi.fn(),
				delete: vi.fn(),
			};

			getGetUserByPhone({
				userRepository: overrideUserRepository,
				cacheGateway: overrideCacheGateway,
			});

			expect(mocks.createUserRepository).not.toHaveBeenCalled();
			expect(mocks.createCacheGateway).not.toHaveBeenCalled();
		});

		it("creates fresh instance when overrides are provided (bypasses cache)", async () => {
			const { getGetUserByPhone } = await import(
				"@/app/composition/users/get-user-by-phone"
			);

			const overrideUserRepository: UserRepository = {
				getByEmail: vi.fn(),
				getByPhone: vi.fn(),
				getByExternalRef: vi.fn(),
				getUsersByExternalRefs: vi.fn(),
				getById: vi.fn(),
				getCredentialsByEmail: vi.fn(),
				create: vi.fn(),
				update: vi.fn(),
				delete: vi.fn(),
				deleteByIdReturningUser: vi.fn(),
				countUsers: vi.fn(),
				listPaginated: vi.fn(),
			};

			const result1 = getGetUserByPhone({
				userRepository: overrideUserRepository,
			});
			const result2 = getGetUserByPhone({
				userRepository: overrideUserRepository,
			});

			expect(result1).not.toBe(result2);
		});
	});
});
