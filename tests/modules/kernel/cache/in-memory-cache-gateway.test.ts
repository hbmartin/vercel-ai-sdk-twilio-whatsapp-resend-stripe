import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";
import { createInMemoryCacheGateway } from "@/tests/mocks/cache/in-memory-cache-gateway";

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: () => ({
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	}),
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
	ttlSeconds: 1,
	buildKey: (params) => `test:${params.id}`,
	schema: testValueSchema,
};

describe("InMemoryCacheGateway", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("returns null for non-existent key", async () => {
		const gateway = createInMemoryCacheGateway();

		const result = await gateway.get(testPolicy, { id: "missing" });

		expect(result).toBeNull();
	});

	it("stores and retrieves value", async () => {
		const gateway = createInMemoryCacheGateway();
		const value: TestValue = { name: "test", count: 42 };

		await gateway.set(testPolicy, { id: "key1" }, value);
		const result = await gateway.get(testPolicy, { id: "key1" });

		expect(result).toEqual(value);
	});

	it("returns null for expired entries", async () => {
		const gateway = createInMemoryCacheGateway();
		const value: TestValue = { name: "expiring", count: 1 };

		await gateway.set(testPolicy, { id: "expiring" }, value);

		// Advance time past TTL
		vi.advanceTimersByTime(1001);

		const result = await gateway.get(testPolicy, { id: "expiring" });

		expect(result).toBeNull();
	});

	it("returns null when value fails type validation", async () => {
		const gateway = createInMemoryCacheGateway();
		const invalidValue = { name: "test" }; // missing count

		// Force set with invalid value
		await gateway.set(
			testPolicy,
			{ id: "invalid" },
			invalidValue as unknown as TestValue,
		);

		const result = await gateway.get(testPolicy, { id: "invalid" });

		expect(result).toBeNull();
	});

	it("deletes cached entry", async () => {
		const gateway = createInMemoryCacheGateway();
		const value: TestValue = { name: "deleteme", count: 99 };

		await gateway.set(testPolicy, { id: "delete" }, value);
		await gateway.delete(testPolicy, { id: "delete" });

		const result = await gateway.get(testPolicy, { id: "delete" });

		expect(result).toBeNull();
	});

	it("handles delete on non-existent key without error", async () => {
		const gateway = createInMemoryCacheGateway();

		await expect(
			gateway.delete(testPolicy, { id: "nonexistent" }),
		).resolves.toBeUndefined();
	});
});
