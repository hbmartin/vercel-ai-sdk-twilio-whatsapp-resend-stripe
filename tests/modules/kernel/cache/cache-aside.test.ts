import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { cacheAside } from "@/modules/kernel/application/cache/cache-aside";
import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";
import { buildCacheGateway } from "./helpers";

interface TestParams {
	id: string;
}

interface TestValue {
	name: string;
}

const testValueSchema = z.object({
	name: z.string(),
});

const testPolicy: CachePolicy<TestParams, TestValue> = {
	name: "test.policy",
	ttlSeconds: 60,
	buildKey: (params) => `test:${params.id}`,
	schema: testValueSchema,
};

describe("cacheAside", () => {
	it("returns cached value on cache hit", async () => {
		const cachedValue: TestValue = { name: "cached" };
		const cacheGateway = buildCacheGateway({
			get: vi.fn().mockResolvedValue(cachedValue),
		});
		const loader = vi.fn();

		const result = await cacheAside({
			cacheGateway,
			policy: testPolicy,
			params: { id: "123" },
			loader,
		});

		expect(result).toEqual(cachedValue);
		expect(loader).not.toHaveBeenCalled();
		expect(cacheGateway.set).not.toHaveBeenCalled();
	});

	it("calls loader and caches on cache miss", async () => {
		const loadedValue: TestValue = { name: "loaded" };
		const cacheGateway = buildCacheGateway();
		const loader = vi.fn().mockResolvedValue(loadedValue);

		const result = await cacheAside({
			cacheGateway,
			policy: testPolicy,
			params: { id: "456" },
			loader,
		});

		expect(result).toEqual(loadedValue);
		expect(loader).toHaveBeenCalled();
		expect(cacheGateway.set).toHaveBeenCalledWith(
			testPolicy,
			{ id: "456" },
			loadedValue,
		);
	});

	it("does not cache null values by default", async () => {
		const cacheGateway = buildCacheGateway();
		const loader = vi.fn().mockResolvedValue(null);

		const result = await cacheAside({
			cacheGateway,
			policy: testPolicy,
			params: { id: "789" },
			loader,
		});

		expect(result).toBeNull();
		expect(cacheGateway.set).not.toHaveBeenCalled();
	});

	it("respects shouldCache predicate when provided", async () => {
		const loadedValue: TestValue = { name: "skip-cache" };
		const policyWithShouldCache: CachePolicy<TestParams, TestValue> = {
			...testPolicy,
			shouldCache: (value) => value !== null && value.name !== "skip-cache",
		};
		const cacheGateway = buildCacheGateway();
		const loader = vi.fn().mockResolvedValue(loadedValue);

		const result = await cacheAside({
			cacheGateway,
			policy: policyWithShouldCache,
			params: { id: "abc" },
			loader,
		});

		expect(result).toEqual(loadedValue);
		expect(cacheGateway.set).not.toHaveBeenCalled();
	});

	it("caches value when shouldCache returns true", async () => {
		const loadedValue: TestValue = { name: "do-cache" };
		const policyWithShouldCache: CachePolicy<TestParams, TestValue> = {
			...testPolicy,
			shouldCache: (value) => value !== null && value.name === "do-cache",
		};
		const cacheGateway = buildCacheGateway();
		const loader = vi.fn().mockResolvedValue(loadedValue);

		const result = await cacheAside({
			cacheGateway,
			policy: policyWithShouldCache,
			params: { id: "def" },
			loader,
		});

		expect(result).toEqual(loadedValue);
		expect(cacheGateway.set).toHaveBeenCalledWith(
			policyWithShouldCache,
			{ id: "def" },
			loadedValue,
		);
	});

	it("falls back to loader when cache read fails", async () => {
		const loadedValue: TestValue = { name: "fallback" };
		const cacheGateway = buildCacheGateway({
			get: vi.fn().mockRejectedValue(new Error("Redis connection failed")),
		});
		const loader = vi.fn().mockResolvedValue(loadedValue);

		const result = await cacheAside({
			cacheGateway,
			policy: testPolicy,
			params: { id: "fallback-test" },
			loader,
		});

		expect(result).toEqual(loadedValue);
		expect(loader).toHaveBeenCalled();
		expect(cacheGateway.set).toHaveBeenCalledWith(
			testPolicy,
			{ id: "fallback-test" },
			loadedValue,
		);
	});
});
