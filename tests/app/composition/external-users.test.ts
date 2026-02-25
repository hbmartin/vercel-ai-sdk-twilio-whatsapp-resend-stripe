import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => {
	const createExternalUserUseCases = vi.fn(() => ({
		resolveUserByPhone: vi.fn(),
		updateExternalUser: vi.fn(),
		updateExternalInviteStatus: vi.fn(),
		listExternalUsers: vi.fn(),
		getFilterListOptions: vi.fn(),
	}));
	const getExternalUserVerificationConfig = vi.fn(() => ({ windowHours: 24 }));
	const getAttioExternalUserAuthorityConfig = vi.fn(() => null);
	const getAttioListAuthorityConfig = vi.fn(() => null);
	const createAttioExternalUserAuthority = vi.fn(() => ({
		authorizeAndGetUser: vi.fn(),
		updateUser: vi.fn(),
		updateInviteStatus: vi.fn(),
		listUsers: vi.fn(),
		getFilterListOptions: vi.fn(),
	}));
	const createAttioListAuthority = vi.fn(() => ({
		authorizeAndGetUser: vi.fn(),
		updateUser: vi.fn(),
		updateInviteStatus: vi.fn(),
		listUsers: vi.fn(),
		getFilterListOptions: vi.fn(),
	}));
	const createUnconfiguredExternalUserAuthority = vi.fn(() => ({
		authorizeAndGetUser: vi.fn(),
		updateUser: vi.fn(),
		updateInviteStatus: vi.fn(),
		listUsers: vi.fn(),
		getFilterListOptions: vi.fn(),
	}));
	const createCacheGateway = vi.fn(() => ({
		get: vi.fn(),
		set: vi.fn(),
		delete: vi.fn(),
	}));
	const createUserCacheManager = vi.fn(() => ({
		invalidateUser: vi.fn(),
		setUser: vi.fn(),
	}));
	const createUserRepository = vi.fn(() => ({
		getByEmail: vi.fn(),
		getByPhone: vi.fn(),
		getById: vi.fn(),
		getCredentialsByEmail: vi.fn(),
		create: vi.fn(),
		update: vi.fn(),
		updateStatusIfCurrent: vi.fn(),
		delete: vi.fn(),
		deleteByIdReturningUser: vi.fn(),
		countUsers: vi.fn(),
		listPaginated: vi.fn(),
	}));
	const getDefaultClock = vi.fn(() => ({
		now: () => new Date("2025-01-01T00:00:00.000Z"),
	}));

	return {
		createExternalUserUseCases,
		getExternalUserVerificationConfig,
		getAttioExternalUserAuthorityConfig,
		getAttioListAuthorityConfig,
		createAttioExternalUserAuthority,
		createAttioListAuthority,
		createUnconfiguredExternalUserAuthority,
		createCacheGateway,
		createUserCacheManager,
		createUserRepository,
		getDefaultClock,
	};
});

vi.mock("@/modules/external-users", () => ({
	createExternalUserUseCases: mocks.createExternalUserUseCases,
}));

vi.mock("@/modules/external-users/config", () => ({
	getExternalUserVerificationConfig: mocks.getExternalUserVerificationConfig,
	getAttioExternalUserAuthorityConfig:
		mocks.getAttioExternalUserAuthorityConfig,
	getAttioListAuthorityConfig: mocks.getAttioListAuthorityConfig,
}));

vi.mock(
	"@/modules/external-users/infrastructure/attio-external-user-authority",
	() => ({
		createAttioExternalUserAuthority: mocks.createAttioExternalUserAuthority,
	}),
);

vi.mock("@/modules/external-users/infrastructure/attio-list-authority", () => ({
	createAttioListAuthority: mocks.createAttioListAuthority,
}));

vi.mock(
	"@/modules/external-users/infrastructure/unconfigured-external-user-authority",
	() => ({
		createUnconfiguredExternalUserAuthority:
			mocks.createUnconfiguredExternalUserAuthority,
	}),
);

vi.mock("@/modules/kernel/infrastructure/cache", () => ({
	createCacheGateway: mocks.createCacheGateway,
}));

vi.mock("@/modules/users/application/cache/user-cache-invalidator", () => ({
	createUserCacheManager: mocks.createUserCacheManager,
}));

vi.mock(
	"@/modules/users/infrastructure/drizzle/user-repository-drizzle",
	() => ({
		createUserRepository: mocks.createUserRepository,
	}),
);

vi.mock("@/app/composition/clock", () => ({
	getDefaultClock: mocks.getDefaultClock,
}));

describe("app/composition/external-users", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
		mocks.getExternalUserVerificationConfig.mockReturnValue({
			windowHours: 24,
		});
		mocks.getAttioExternalUserAuthorityConfig.mockReturnValue(null);
		mocks.getAttioListAuthorityConfig.mockReturnValue(null);
	});

	it("uses Attio authority when ATTIO config is present", async () => {
		mocks.getAttioExternalUserAuthorityConfig.mockReturnValue({
			apiKey: "attio-api-key",
		});

		const { getExternalUserUseCases } = await import(
			"@/app/composition/external-users"
		);
		getExternalUserUseCases();

		expect(mocks.createAttioExternalUserAuthority).toHaveBeenCalledWith(
			expect.objectContaining({
				apiKey: "attio-api-key",
				logger: expect.objectContaining({
					debug: expect.any(Function),
					info: expect.any(Function),
					warn: expect.any(Function),
					error: expect.any(Function),
				}),
			}),
		);
		expect(
			mocks.createUnconfiguredExternalUserAuthority,
		).not.toHaveBeenCalled();
		expect(mocks.createExternalUserUseCases).toHaveBeenCalledWith(
			expect.objectContaining({
				externalUserAuthority:
					mocks.createAttioExternalUserAuthority.mock.results[0]?.value,
			}),
		);
	});

	it("uses unconfigured authority when ATTIO config is missing", async () => {
		mocks.getAttioExternalUserAuthorityConfig.mockReturnValue(null);

		const { getExternalUserUseCases } = await import(
			"@/app/composition/external-users"
		);
		getExternalUserUseCases();

		expect(mocks.createUnconfiguredExternalUserAuthority).toHaveBeenCalledTimes(
			1,
		);
		expect(mocks.createAttioExternalUserAuthority).not.toHaveBeenCalled();
		expect(mocks.createExternalUserUseCases).toHaveBeenCalledWith(
			expect.objectContaining({
				externalUserAuthority:
					mocks.createUnconfiguredExternalUserAuthority.mock.results[0]?.value,
			}),
		);
	});

	it("prefers explicit externalUserAuthority override over Attio config", async () => {
		mocks.getAttioExternalUserAuthorityConfig.mockReturnValue({
			apiKey: "attio-api-key",
		});
		const overrideAuthority = {
			authorizeAndGetUser: vi.fn(),
			updateUser: vi.fn(),
			updateInviteStatus: vi.fn(),
			listUsers: vi.fn(),
			getFilterListOptions: vi.fn(),
		};

		const { getExternalUserUseCases } = await import(
			"@/app/composition/external-users"
		);
		getExternalUserUseCases({ externalUserAuthority: overrideAuthority });

		expect(mocks.createAttioExternalUserAuthority).not.toHaveBeenCalled();
		expect(
			mocks.createUnconfiguredExternalUserAuthority,
		).not.toHaveBeenCalled();
		expect(mocks.createExternalUserUseCases).toHaveBeenCalledWith(
			expect.objectContaining({
				externalUserAuthority: overrideAuthority,
			}),
		);
	});

	it("uses AttioListAuthority when list config is present", async () => {
		mocks.getAttioListAuthorityConfig.mockReturnValue({
			apiKey: "attio-api-key",
			listId: "list-123",
			inviteStatusId: "status-invited",
		});
		mocks.getAttioExternalUserAuthorityConfig.mockReturnValue({
			apiKey: "attio-api-key",
		});

		const { getExternalUserUseCases } = await import(
			"@/app/composition/external-users"
		);
		getExternalUserUseCases();

		expect(mocks.createAttioListAuthority).toHaveBeenCalledWith(
			expect.objectContaining({
				apiKey: "attio-api-key",
				listId: "list-123",
				inviteStatusId: "status-invited",
				cacheGateway: expect.objectContaining({
					get: expect.any(Function),
					set: expect.any(Function),
					delete: expect.any(Function),
				}),
				logger: expect.objectContaining({
					debug: expect.any(Function),
					info: expect.any(Function),
					warn: expect.any(Function),
					error: expect.any(Function),
				}),
			}),
		);
		expect(mocks.createAttioExternalUserAuthority).not.toHaveBeenCalled();
		expect(
			mocks.createUnconfiguredExternalUserAuthority,
		).not.toHaveBeenCalled();
		expect(mocks.createExternalUserUseCases).toHaveBeenCalledWith(
			expect.objectContaining({
				externalUserAuthority:
					mocks.createAttioListAuthority.mock.results[0]?.value,
			}),
		);
	});
});
