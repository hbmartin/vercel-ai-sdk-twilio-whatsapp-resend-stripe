import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";

vi.mock("server-only", () => ({}));

vi.mock("@/modules/kernel/observability/logger", () => ({
	createLogger: () => ({
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	}),
}));

vi.mock("@/modules/kernel/observability/context", () => ({
	getRequestContext: () => ({ requestId: "test-request-id" }),
}));

interface TestParams {
	id: string;
}

interface TestValue {
	name: string;
	count: number;
}

const testValueSchema = z.object({
	name: z.string(),
	count: z.number(),
});

const testPolicy: CachePolicy<TestParams, TestValue> = {
	name: "test.policy",
	ttlSeconds: 300,
	buildKey: (params) => `test:${params.id}`,
	schema: testValueSchema,
};

describe("UpstashCacheGateway", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	describe("get", () => {
		it("returns value when cache hit and valid", async () => {
			const mockRedis = {
				get: vi.fn().mockResolvedValue({ name: "cached", count: 42 }),
			};

			const { createUpstashCacheGateway } = await import(
				"@/modules/kernel/infrastructure/cache/upstash-cache-gateway"
			);

			const gateway = createUpstashCacheGateway(mockRedis as never);

			const result = await gateway.get(testPolicy, { id: "key1" });

			expect(result).toEqual({ name: "cached", count: 42 });
			expect(mockRedis.get).toHaveBeenCalledWith("test:key1");
		});

		it("returns null when cache miss", async () => {
			const mockRedis = {
				get: vi.fn().mockResolvedValue(null),
			};

			const { createUpstashCacheGateway } = await import(
				"@/modules/kernel/infrastructure/cache/upstash-cache-gateway"
			);

			const gateway = createUpstashCacheGateway(mockRedis as never);

			const result = await gateway.get(testPolicy, { id: "missing" });

			expect(result).toBeNull();
		});

		it("returns null when value fails type validation", async () => {
			const mockRedis = {
				get: vi.fn().mockResolvedValue({ name: "invalid" }), // missing count
			};

			const { createUpstashCacheGateway } = await import(
				"@/modules/kernel/infrastructure/cache/upstash-cache-gateway"
			);

			const gateway = createUpstashCacheGateway(mockRedis as never);

			const result = await gateway.get(testPolicy, { id: "invalid" });

			expect(result).toBeNull();
		});

		it("returns null when redis throws", async () => {
			const mockRedis = {
				get: vi.fn().mockRejectedValue(new Error("connection refused")),
			};

			const { createUpstashCacheGateway } = await import(
				"@/modules/kernel/infrastructure/cache/upstash-cache-gateway"
			);

			const gateway = createUpstashCacheGateway(mockRedis as never);

			const result = await gateway.get(testPolicy, { id: "error" });

			expect(result).toBeNull();
		});
	});

	describe("set", () => {
		it("stores value with ttl", async () => {
			const mockRedis = {
				set: vi.fn().mockResolvedValue("OK"),
			};

			const { createUpstashCacheGateway } = await import(
				"@/modules/kernel/infrastructure/cache/upstash-cache-gateway"
			);

			const gateway = createUpstashCacheGateway(mockRedis as never);

			await gateway.set(
				testPolicy,
				{ id: "key1" },
				{ name: "value", count: 1 },
			);

			expect(mockRedis.set).toHaveBeenCalledWith(
				"test:key1",
				{ name: "value", count: 1 },
				{ ex: 300 },
			);
		});

		it("does not throw when redis fails", async () => {
			const mockRedis = {
				set: vi.fn().mockRejectedValue(new Error("write failed")),
			};

			const { createUpstashCacheGateway } = await import(
				"@/modules/kernel/infrastructure/cache/upstash-cache-gateway"
			);

			const gateway = createUpstashCacheGateway(mockRedis as never);

			await expect(
				gateway.set(testPolicy, { id: "key1" }, { name: "value", count: 1 }),
			).resolves.toBeUndefined();
		});

		it("skips cache when shouldCache returns false", async () => {
			const mockRedis = {
				set: vi.fn().mockResolvedValue("OK"),
			};

			const policyWithShouldCache: CachePolicy<TestParams, TestValue> = {
				...testPolicy,
				shouldCache: (value) => value.count > 0,
			};

			const { createUpstashCacheGateway } = await import(
				"@/modules/kernel/infrastructure/cache/upstash-cache-gateway"
			);

			const gateway = createUpstashCacheGateway(mockRedis as never);

			await gateway.set(
				policyWithShouldCache,
				{ id: "key1" },
				{ name: "value", count: 0 },
			);

			expect(mockRedis.set).not.toHaveBeenCalled();
		});

		it("caches when shouldCache returns true", async () => {
			const mockRedis = {
				set: vi.fn().mockResolvedValue("OK"),
			};

			const policyWithShouldCache: CachePolicy<TestParams, TestValue> = {
				...testPolicy,
				shouldCache: (value) => value.count > 0,
			};

			const { createUpstashCacheGateway } = await import(
				"@/modules/kernel/infrastructure/cache/upstash-cache-gateway"
			);

			const gateway = createUpstashCacheGateway(mockRedis as never);

			await gateway.set(
				policyWithShouldCache,
				{ id: "key1" },
				{ name: "value", count: 5 },
			);

			expect(mockRedis.set).toHaveBeenCalledWith(
				"test:key1",
				{ name: "value", count: 5 },
				{ ex: 300 },
			);
		});
	});

	describe("delete", () => {
		it("deletes key from cache", async () => {
			const mockRedis = {
				del: vi.fn().mockResolvedValue(1),
			};

			const { createUpstashCacheGateway } = await import(
				"@/modules/kernel/infrastructure/cache/upstash-cache-gateway"
			);

			const gateway = createUpstashCacheGateway(mockRedis as never);

			await gateway.delete(testPolicy, { id: "key1" });

			expect(mockRedis.del).toHaveBeenCalledWith("test:key1");
		});

		it("does not throw when redis fails", async () => {
			const mockRedis = {
				del: vi.fn().mockRejectedValue(new Error("delete failed")),
			};

			const { createUpstashCacheGateway } = await import(
				"@/modules/kernel/infrastructure/cache/upstash-cache-gateway"
			);

			const gateway = createUpstashCacheGateway(mockRedis as never);

			await expect(
				gateway.delete(testPolicy, { id: "key1" }),
			).resolves.toBeUndefined();
		});
	});
});
