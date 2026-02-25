import { describe, expect, it, vi } from "vitest";
import { normalizedEmailSchema } from "@/modules/kernel";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import { asUserId, toE164PhoneNumber } from "@/modules/kernel/domain";
import { userByEmailCachePolicy } from "@/modules/users/application/cache/user-by-email-cache-policy";
import {
	userByExternalRefCacheMissValue,
	userByExternalRefCachePolicy,
} from "@/modules/users/application/cache/user-by-external-ref-cache-policy";
import { userByPhoneCachePolicy } from "@/modules/users/application/cache/user-by-phone-cache-policy";
import { createUserCacheManager } from "@/modules/users/application/cache/user-cache-invalidator";
import { type User, userSchema } from "@/modules/users/domain";
import { createInMemoryCacheGateway } from "@/tests/mocks/cache/in-memory-cache-gateway";

const buildCacheGateway = (
	overrides: Partial<CacheGateway> = {},
): CacheGateway => ({
	get: vi.fn().mockResolvedValue(null),
	set: vi.fn().mockResolvedValue(undefined),
	delete: vi.fn().mockResolvedValue(undefined),
	...overrides,
});

describe("user cache manager", () => {
	it("invalidates cache for user by email and phone", async () => {
		const cacheGateway = buildCacheGateway();
		const cacheManager = createUserCacheManager({ cacheGateway });

		const user: User = {
			id: asUserId("user-1"),
			name: "Test User",
			email: normalizedEmailSchema.parse("test@example.com"),
			phone: toE164PhoneNumber("+15555550100"),
			kind: "internal",
			status: "active",
		};

		await cacheManager.invalidateUser(user);

		expect(cacheGateway.delete).toHaveBeenCalledTimes(2);
		expect(cacheGateway.delete).toHaveBeenCalledWith(userByEmailCachePolicy, {
			email: "test@example.com",
		});
		expect(cacheGateway.delete).toHaveBeenCalledWith(userByPhoneCachePolicy, {
			phone: "+15555550100",
		});
	});

	it("invalidates both caches in parallel", async () => {
		const deleteOrder: string[] = [];
		const cacheGateway = buildCacheGateway({
			delete: vi.fn().mockImplementation(async (policy) => {
				deleteOrder.push(policy.name);
			}),
		});
		const cacheManager = createUserCacheManager({ cacheGateway });

		const user: User = {
			id: asUserId("user-2"),
			name: "Parallel User",
			email: normalizedEmailSchema.parse("parallel@example.com"),
			phone: toE164PhoneNumber("+15555550200"),
			kind: "internal",
			status: "active",
		};

		await cacheManager.invalidateUser(user);

		expect(deleteOrder).toHaveLength(2);
		expect(deleteOrder).toContain("users.by_email");
		expect(deleteOrder).toContain("users.by_phone");
	});

	it("sets cache for user by email and phone", async () => {
		const cacheGateway = buildCacheGateway();
		const cacheManager = createUserCacheManager({ cacheGateway });

		const user: User = {
			id: asUserId("user-3"),
			name: "Set User",
			email: normalizedEmailSchema.parse("set@example.com"),
			phone: toE164PhoneNumber("+15555550300"),
			kind: "internal",
			status: "active",
		};

		await cacheManager.setUser(user);

		expect(cacheGateway.set).toHaveBeenCalledTimes(2);
		expect(cacheGateway.set).toHaveBeenCalledWith(
			userByEmailCachePolicy,
			{ email: "set@example.com" },
			user,
		);
		expect(cacheGateway.set).toHaveBeenCalledWith(
			userByPhoneCachePolicy,
			{ phone: "+15555550300" },
			user,
		);
	});

	it("sets both caches in parallel", async () => {
		const setOrder: string[] = [];
		const cacheGateway = buildCacheGateway({
			set: vi.fn().mockImplementation(async (policy) => {
				setOrder.push(policy.name);
			}),
		});
		const cacheManager = createUserCacheManager({ cacheGateway });

		const user: User = {
			id: asUserId("user-4"),
			name: "Parallel Set User",
			email: normalizedEmailSchema.parse("parallel-set@example.com"),
			phone: toE164PhoneNumber("+15555550400"),
			kind: "internal",
			status: "active",
		};

		await cacheManager.setUser(user);

		expect(setOrder).toHaveLength(2);
		expect(setOrder).toContain("users.by_email");
		expect(setOrder).toContain("users.by_phone");
	});

	it("invalidates external ref cache for external users", async () => {
		const cacheGateway = buildCacheGateway();
		const cacheManager = createUserCacheManager({ cacheGateway });
		const user: User = {
			id: asUserId("user-5"),
			name: "External User",
			email: normalizedEmailSchema.parse("external@example.com"),
			phone: toE164PhoneNumber("+15555550500"),
			kind: "external",
			status: "active",
			externalSource: "attio",
			externalRef: "attio-1",
			lastExternalVerificationAt: new Date("2025-01-01T00:00:00.000Z"),
		};

		await cacheManager.invalidateUser(user);

		expect(cacheGateway.delete).toHaveBeenCalledTimes(3);
		expect(cacheGateway.delete).toHaveBeenCalledWith(
			userByExternalRefCachePolicy,
			{ externalSource: "attio", externalRef: "attio-1" },
		);
	});

	it("sets external ref cache for external users", async () => {
		const cacheGateway = buildCacheGateway();
		const cacheManager = createUserCacheManager({ cacheGateway });
		const user: User = {
			id: asUserId("user-6"),
			name: "External User",
			email: normalizedEmailSchema.parse("external-set@example.com"),
			phone: toE164PhoneNumber("+15555550600"),
			kind: "external",
			status: "active",
			externalSource: "attio",
			externalRef: "attio-2",
			lastExternalVerificationAt: new Date("2025-01-01T00:00:00.000Z"),
		};

		await cacheManager.setUser(user);

		expect(cacheGateway.set).toHaveBeenCalledTimes(3);
		expect(cacheGateway.set).toHaveBeenCalledWith(
			userByExternalRefCachePolicy,
			{ externalSource: "attio", externalRef: "attio-2" },
			user,
		);
	});

	it("overwrites cached external ref miss sentinels for external users", async () => {
		const cacheGateway = createInMemoryCacheGateway();
		const cacheManager = createUserCacheManager({ cacheGateway });
		await cacheGateway.set(
			userByExternalRefCachePolicy,
			{ externalSource: "attio", externalRef: "attio-3" },
			userByExternalRefCacheMissValue,
		);
		const user: User = {
			id: asUserId("user-7"),
			name: "External Overwrite User",
			email: normalizedEmailSchema.parse("external-overwrite@example.com"),
			phone: toE164PhoneNumber("+15555550700"),
			kind: "external",
			status: "active",
			externalSource: "attio",
			externalRef: "attio-3",
			lastExternalVerificationAt: new Date("2025-01-01T00:00:00.000Z"),
		};

		await cacheManager.setUser(user);

		const cached = await cacheGateway.get(userByExternalRefCachePolicy, {
			externalSource: "attio",
			externalRef: "attio-3",
		});
		expect(cached).toEqual(user);
	});
});

describe("userByEmailCachePolicy", () => {
	it("has correct name and ttl", () => {
		expect(userByEmailCachePolicy.name).toBe("users.by_email");
		expect(userByEmailCachePolicy.ttlSeconds).toBe(300);
	});

	it("builds key with encoded email", () => {
		const key = userByEmailCachePolicy.buildKey({
			email: normalizedEmailSchema.parse("user@example.com"),
		});
		expect(key).toBe("users:email:user%40example.com");
	});

	it("builds key with special characters encoded", () => {
		const key = userByEmailCachePolicy.buildKey({
			email: normalizedEmailSchema.parse("user+tag@example.com"),
		});
		expect(key).toBe("users:email:user%2Btag%40example.com");
	});

	it("validates user objects correctly", () => {
		const validUser: User = {
			id: asUserId("user-1"),
			name: "Valid User",
			email: normalizedEmailSchema.parse("test@example.com"),
			phone: toE164PhoneNumber("+15555550100"),
			kind: "internal",
			status: "active",
		};
		expect(userByEmailCachePolicy.schema.safeParse(validUser).success).toBe(
			true,
		);
	});

	it("rejects invalid objects", () => {
		expect(userByEmailCachePolicy.schema.safeParse(null).success).toBe(false);
		expect(userByEmailCachePolicy.schema.safeParse(undefined).success).toBe(
			false,
		);
		expect(userByEmailCachePolicy.schema.safeParse({}).success).toBe(false);
		expect(
			userByEmailCachePolicy.schema.safeParse({ id: "user-1" }).success,
		).toBe(false);
		expect(
			userByEmailCachePolicy.schema.safeParse({
				id: "user-1",
				email: "test@test.com",
			}).success,
		).toBe(false);
	});

	it("shouldCache returns true for non-null values", () => {
		const user: User = {
			id: asUserId("user-1"),
			name: "Cache User",
			email: normalizedEmailSchema.parse("test@example.com"),
			phone: toE164PhoneNumber("+15555550100"),
			kind: "internal",
			status: "active",
		};
		expect(userByEmailCachePolicy.shouldCache(user)).toBe(true);
	});

	it("shouldCache returns false for null", () => {
		expect(userByEmailCachePolicy.shouldCache(null as unknown as User)).toBe(
			false,
		);
	});
});

describe("userByPhoneCachePolicy", () => {
	it("has correct name and ttl", () => {
		expect(userByPhoneCachePolicy.name).toBe("users.by_phone");
		expect(userByPhoneCachePolicy.ttlSeconds).toBe(300);
	});

	it("builds key with encoded phone (WhatsAppNumber format)", () => {
		const key = userByPhoneCachePolicy.buildKey({
			phone: "whatsapp:+15555550100",
		});
		expect(key).toBe("users:phone:whatsapp%3A%2B15555550100");
	});

	it("validates user objects correctly", () => {
		const validUser: User = {
			id: asUserId("user-1"),
			name: "Phone User",
			email: normalizedEmailSchema.parse("test@example.com"),
			phone: toE164PhoneNumber("+15555550100"),
			kind: "internal",
			status: "active",
		};
		expect(userByPhoneCachePolicy.schema.safeParse(validUser).success).toBe(
			true,
		);
	});

	it("rejects invalid objects", () => {
		expect(userByPhoneCachePolicy.schema.safeParse(null).success).toBe(false);
		expect(userByPhoneCachePolicy.schema.safeParse(undefined).success).toBe(
			false,
		);
		expect(userByPhoneCachePolicy.schema.safeParse({}).success).toBe(false);
		expect(
			userByPhoneCachePolicy.schema.safeParse({ id: "user-1" }).success,
		).toBe(false);
	});

	it("shouldCache returns true for non-null values", () => {
		const user: User = {
			id: asUserId("user-1"),
			name: "Phone Cache User",
			email: normalizedEmailSchema.parse("test@example.com"),
			phone: toE164PhoneNumber("+15555550100"),
			kind: "internal",
			status: "active",
		};
		expect(userByPhoneCachePolicy.shouldCache(user)).toBe(true);
	});

	it("shouldCache returns false for null", () => {
		expect(userByPhoneCachePolicy.shouldCache(null as unknown as User)).toBe(
			false,
		);
	});
});

describe("userByExternalRefCachePolicy", () => {
	it("has correct name and ttl", () => {
		expect(userByExternalRefCachePolicy.name).toBe("users.by_external_ref");
		expect(userByExternalRefCachePolicy.ttlSeconds).toBe(300);
	});

	it("builds key with encoded external source and external ref", () => {
		const key = userByExternalRefCachePolicy.buildKey({
			externalSource: "attio/source",
			externalRef: "attio/ref:1",
		});
		expect(key).toBe("users:external_ref:attio%2Fsource:attio%2Fref%3A1");
	});

	it("accepts typed miss sentinel values", () => {
		expect(
			userByExternalRefCachePolicy.schema.safeParse(
				userByExternalRefCacheMissValue,
			).success,
		).toBe(true);
	});

	it("rejects untyped miss-like values", () => {
		expect(
			userByExternalRefCachePolicy.schema.safeParse({ type: "missing" })
				.success,
		).toBe(false);
		expect(userByExternalRefCachePolicy.schema.safeParse({}).success).toBe(
			false,
		);
	});

	it("rejects miss sentinel objects with additional fields", () => {
		expect(
			userByExternalRefCachePolicy.schema.safeParse({
				type: "miss",
				kind: "external",
			}).success,
		).toBe(false);
	});

	it("accepts external users even when they include a type field", () => {
		expect(
			userByExternalRefCachePolicy.schema.safeParse({
				id: "user-type-field",
				name: "External Typed User",
				email: "typed@example.com",
				phone: "+15555550999",
				kind: "external",
				status: "active",
				externalSource: "attio",
				externalRef: "attio-type-field",
				lastExternalVerificationAt: new Date("2025-01-01T00:00:00.000Z"),
				type: "miss",
			}).success,
		).toBe(true);
	});
});

describe("userSchema validation", () => {
	it("returns true for valid user object", () => {
		const user = {
			id: "user-123",
			name: "Valid User",
			kind: "internal",
			status: "active",
			email: "test@example.com",
			phone: "+15555550100",
		};
		expect(userSchema.safeParse(user).success).toBe(true);
	});

	it("returns false for null", () => {
		expect(userSchema.safeParse(null).success).toBe(false);
	});

	it("returns false for undefined", () => {
		expect(userSchema.safeParse(undefined).success).toBe(false);
	});

	it("returns false for non-object", () => {
		expect(userSchema.safeParse("string").success).toBe(false);
		expect(userSchema.safeParse(123).success).toBe(false);
		expect(userSchema.safeParse(true).success).toBe(false);
	});

	it("returns false for array", () => {
		expect(userSchema.safeParse([]).success).toBe(false);
	});

	it("returns false for object missing id", () => {
		expect(
			userSchema.safeParse({
				name: "Missing Id",
				kind: "internal",
				status: "active",
				email: "test@example.com",
				phone: "+15555550100",
			}).success,
		).toBe(false);
	});

	it("returns false for object missing email", () => {
		expect(
			userSchema.safeParse({
				id: "user-1",
				name: "Missing Email",
				kind: "internal",
				status: "active",
				phone: "+15555550100",
			}).success,
		).toBe(false);
	});

	it("returns false for object missing phone", () => {
		expect(
			userSchema.safeParse({
				id: "user-1",
				name: "Missing Phone",
				kind: "internal",
				status: "active",
				email: "test@example.com",
			}).success,
		).toBe(false);
	});

	it("returns false for object missing name", () => {
		expect(
			userSchema.safeParse({
				id: "user-1",
				kind: "internal",
				status: "active",
				email: "test@example.com",
				phone: "+15555550100",
			}).success,
		).toBe(false);
	});

	it("returns false for object missing kind", () => {
		expect(
			userSchema.safeParse({
				id: "user-1",
				name: "Missing Kind",
				email: "test@example.com",
				phone: "+15555550100",
			}).success,
		).toBe(false);
	});

	it("returns false when id is not a string", () => {
		expect(
			userSchema.safeParse({
				id: 123,
				name: "Invalid Id",
				kind: "internal",
				status: "active",
				email: "test@example.com",
				phone: "+15555550100",
			}).success,
		).toBe(false);
	});

	it("returns false when email is not a string", () => {
		expect(
			userSchema.safeParse({
				id: "user-1",
				name: "Invalid Email",
				kind: "internal",
				status: "active",
				email: 123,
				phone: "+15555550100",
			}).success,
		).toBe(false);
	});

	it("returns false when phone is not a string", () => {
		expect(
			userSchema.safeParse({
				id: "user-1",
				name: "Invalid Phone",
				kind: "internal",
				status: "active",
				email: "test@example.com",
				phone: 123,
			}).success,
		).toBe(false);
	});
});
