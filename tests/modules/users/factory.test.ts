import { describe, expect, it, vi } from "vitest";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { Logger } from "@/modules/kernel/observability";
import type { PasswordHasher } from "@/modules/users/application/ports/password-hasher";
import type { UserRepository } from "@/modules/users/application/ports/user-repository";

const createUserRepositoryStub = (): UserRepository => ({
	create: vi.fn(),
	getByEmail: vi.fn(),
	getByPhone: vi.fn(),
	getByExternalRef: vi.fn(),
	getUsersByExternalRefs: vi.fn(),
	getById: vi.fn(),
	getCredentialsByEmail: vi.fn(),
	getCredentialsById: vi.fn(),
	resetTotp: vi.fn(),
	setTotp: vi.fn(),
	consumeTotpWindow: vi.fn(),

	update: vi.fn(),
	delete: vi.fn(),
	deleteByIdReturningUser: vi.fn(),
	countUsers: vi.fn(),
	listPaginated: vi.fn(),
});

const createPasswordHasherStub = (): PasswordHasher => ({
	hash: vi.fn(),
	verify: vi.fn(),
});

const createCacheGatewayStub = (): CacheGateway => ({
	get: vi.fn().mockResolvedValue(null),
	set: vi.fn().mockResolvedValue(undefined),
	delete: vi.fn().mockResolvedValue(undefined),
});

const createLoggerStub = (): Logger => ({
	debug: vi.fn(),
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
});

describe("createUserUseCases", () => {
	it("returns an object with all expected use case methods", async () => {
		const { createUserUseCases } = await import("@/modules/users/factory");
		const useCases = createUserUseCases({
			userRepository: createUserRepositoryStub(),
			passwordHasher: createPasswordHasherStub(),
			cacheGateway: createCacheGatewayStub(),
			dummyPasswordHash: "dummy-hash",
			logger: createLoggerStub(),
		});

		expect(useCases).toHaveProperty("createUser");
		expect(useCases).toHaveProperty("getUserByEmail");
		expect(useCases).toHaveProperty("getUserByExternalRef");
		expect(useCases).toHaveProperty("getUsersByExternalRefs");
		expect(useCases).toHaveProperty("invalidateUserByExternalRefCache");
		expect(useCases).toHaveProperty("getUserByPhone");
		expect(useCases).toHaveProperty("authenticateSession");

		expect(typeof useCases.createUser).toBe("function");
		expect(typeof useCases.getUserByEmail).toBe("function");
		expect(typeof useCases.getUserByExternalRef).toBe("function");
		expect(typeof useCases.getUsersByExternalRefs).toBe("function");
		expect(typeof useCases.invalidateUserByExternalRefCache).toBe("function");
		expect(typeof useCases.getUserByPhone).toBe("function");
		expect(typeof useCases.authenticateSession).toBe("function");
	});

	it("accepts custom userRepository override", async () => {
		const { createUserUseCases } = await import("@/modules/users/factory");
		const customRepo = createUserRepositoryStub();

		const useCases = createUserUseCases({
			userRepository: customRepo,
			passwordHasher: createPasswordHasherStub(),
			cacheGateway: createCacheGatewayStub(),
			dummyPasswordHash: "dummy-hash",
			logger: createLoggerStub(),
		});

		expect(useCases).toBeDefined();
		expect(typeof useCases.createUser).toBe("function");
	});

	it("accepts custom passwordHasher override", async () => {
		const { createUserUseCases } = await import("@/modules/users/factory");
		const customHasher = {
			hash: vi.fn().mockResolvedValue("custom-hash"),
			verify: vi.fn().mockResolvedValue(true),
		};

		const useCases = createUserUseCases({
			userRepository: createUserRepositoryStub(),
			passwordHasher: customHasher,
			cacheGateway: createCacheGatewayStub(),
			dummyPasswordHash: "dummy-hash",
			logger: createLoggerStub(),
		});

		expect(useCases).toBeDefined();
		expect(typeof useCases.authenticateSession).toBe("function");
	});

	it("accepts custom dummyPasswordHash override", async () => {
		const { createUserUseCases } = await import("@/modules/users/factory");

		const useCases = createUserUseCases({
			userRepository: createUserRepositoryStub(),
			passwordHasher: createPasswordHasherStub(),
			cacheGateway: createCacheGatewayStub(),
			dummyPasswordHash: "custom-dummy-hash",
			logger: createLoggerStub(),
		});

		expect(useCases).toBeDefined();
		expect(typeof useCases.authenticateSession).toBe("function");
	});

	it("accepts custom cacheGateway override", async () => {
		const { createUserUseCases } = await import("@/modules/users/factory");
		const customCacheGateway = createCacheGatewayStub();

		const useCases = createUserUseCases({
			userRepository: createUserRepositoryStub(),
			passwordHasher: createPasswordHasherStub(),
			cacheGateway: customCacheGateway,
			dummyPasswordHash: "dummy-hash",
			logger: createLoggerStub(),
		});

		expect(useCases).toBeDefined();
		expect(typeof useCases.getUserByEmail).toBe("function");
	});

	it("passes injected logger to authenticate-session use case", async () => {
		vi.resetModules();
		const mockCreateAuthenticateSession = vi.fn().mockReturnValue(vi.fn());
		vi.doMock(
			"@/modules/users/application/use-cases/authenticate-session",
			() => ({ createAuthenticateSession: mockCreateAuthenticateSession }),
		);

		const { createUserUseCases } = await import("@/modules/users/factory");
		const logger = createLoggerStub();

		createUserUseCases({
			userRepository: createUserRepositoryStub(),
			passwordHasher: createPasswordHasherStub(),
			cacheGateway: createCacheGatewayStub(),
			dummyPasswordHash: "dummy-hash",
			logger,
		});

		expect(mockCreateAuthenticateSession).toHaveBeenCalledWith(
			expect.objectContaining({ logger }),
		);
	});
});
