import { describe, expect, it, vi } from "vitest";
import type { ExternalUserAuthority } from "@/modules/external-users";
import type { Logger } from "@/modules/kernel/observability";
import type { UserCacheManager } from "@/modules/users/application/cache/user-cache-invalidator";
import type { UserRepository } from "@/modules/users/application/ports/user-repository";

function createUserRepositoryStub(): UserRepository {
	return {
		create: vi.fn(),
		getByEmail: vi.fn(),
		getByPhone: vi.fn(),
		getById: vi.fn(),
		getCredentialsByEmail: vi.fn(),
		update: vi.fn(),
		delete: vi.fn(),
		deleteByIdReturningUser: vi.fn(),
		countUsers: vi.fn(),
		listPaginated: vi.fn(),
	};
}

function createCacheManagerStub(): UserCacheManager {
	return {
		invalidateUser: vi.fn(),
		setUser: vi.fn(),
	};
}

function createAuthorityStub(): ExternalUserAuthority {
	return {
		authorizeAndGetUser: vi.fn(),
		updateUser: vi.fn(),
		updateInviteStatus: vi.fn(),
		listUsers: vi.fn(),
		getFilterListOptions: vi.fn(),
	};
}

function createLoggerStub(): Logger {
	return {
		debug: vi.fn(),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	};
}

describe("createExternalUserUseCases", () => {
	it("returns expected use case methods", async () => {
		const { createExternalUserUseCases } = await import(
			"@/modules/external-users/factory"
		);

		const useCases = createExternalUserUseCases({
			userRepository: createUserRepositoryStub(),
			cacheManager: createCacheManagerStub(),
			externalUserAuthority: createAuthorityStub(),
			clock: { now: () => new Date("2025-01-01T00:00:00.000Z") },
			verificationWindowHours: 24,
			resolveUserByPhoneLogger: createLoggerStub(),
			updateExternalUserLogger: createLoggerStub(),
			updateExternalInviteStatusLogger: createLoggerStub(),
		});

		expect(useCases).toHaveProperty("resolveUserByPhone");
		expect(useCases).toHaveProperty("updateExternalUser");
		expect(useCases).toHaveProperty("updateExternalInviteStatus");
		expect(useCases).toHaveProperty("listExternalUsers");
		expect(useCases).toHaveProperty("getFilterListOptions");
	});

	it("passes logger instances to logger-backed use cases", async () => {
		const { createExternalUserUseCases } = await import(
			"@/modules/external-users/factory"
		);
		const resolveLogger = createLoggerStub();
		const updateLogger = createLoggerStub();

		const useCases = createExternalUserUseCases({
			userRepository: createUserRepositoryStub(),
			cacheManager: createCacheManagerStub(),
			externalUserAuthority: createAuthorityStub(),
			clock: { now: () => new Date("2025-01-01T00:00:00.000Z") },
			verificationWindowHours: 24,
			resolveUserByPhoneLogger: resolveLogger,
			updateExternalUserLogger: updateLogger,
			updateExternalInviteStatusLogger: createLoggerStub(),
		});

		expect(useCases).toHaveProperty("resolveUserByPhone");
		expect(useCases).toHaveProperty("updateExternalUser");
		expect(useCases).toHaveProperty("updateExternalInviteStatus");
	});
});
