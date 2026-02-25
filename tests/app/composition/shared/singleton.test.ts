import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("createCachedFactory", () => {
	it("caches the result when called without overrides", async () => {
		const { createCachedFactory } = await import(
			"@/app/composition/shared/singleton"
		);
		const createFn = vi.fn(() => ({ value: Math.random() }));
		const factory = createCachedFactory(createFn);

		const result1 = factory();
		const result2 = factory();

		expect(result1).toBe(result2);
		expect(createFn).toHaveBeenCalledTimes(1);
	});

	it("does not cache when overrides are provided", async () => {
		const { createCachedFactory } = await import(
			"@/app/composition/shared/singleton"
		);
		const createFn = vi.fn((overrides?: { name: string }) => ({
			name: overrides?.name ?? "default",
		}));
		const factory = createCachedFactory(createFn);

		const result1 = factory({ name: "first" });
		const result2 = factory({ name: "second" });

		expect(result1.name).toBe("first");
		expect(result2.name).toBe("second");
		expect(result1).not.toBe(result2);
		expect(createFn).toHaveBeenCalledTimes(2);
	});

	it("treats empty object as no overrides (uses cache)", async () => {
		const { createCachedFactory } = await import(
			"@/app/composition/shared/singleton"
		);
		const createFn = vi.fn(() => ({ value: Math.random() }));
		const factory = createCachedFactory(createFn);

		const result1 = factory();
		const result2 = factory({} as Record<string, never>);

		expect(result1).toBe(result2);
		expect(createFn).toHaveBeenCalledTimes(1);
	});

	it("treats undefined as no overrides (uses cache)", async () => {
		const { createCachedFactory } = await import(
			"@/app/composition/shared/singleton"
		);
		const createFn = vi.fn(() => ({ value: Math.random() }));
		const factory = createCachedFactory(createFn);

		const result1 = factory();
		const result2 = factory(undefined);

		expect(result1).toBe(result2);
		expect(createFn).toHaveBeenCalledTimes(1);
	});

	it("treats null as no overrides (uses cache)", async () => {
		const { createCachedFactory } = await import(
			"@/app/composition/shared/singleton"
		);
		const createFn = vi.fn(() => ({ value: Math.random() }));
		const factory = createCachedFactory(createFn);

		const result1 = factory();
		const result2 = factory(null);

		expect(result1).toBe(result2);
		expect(createFn).toHaveBeenCalledTimes(1);
	});

	it("returns cached value after first call with overrides then without", async () => {
		const { createCachedFactory } = await import(
			"@/app/composition/shared/singleton"
		);
		const createFn = vi.fn((overrides?: { name: string }) => ({
			name: overrides?.name ?? "default",
		}));
		const factory = createCachedFactory(createFn);

		const resultWithOverrides = factory({ name: "custom" });
		const resultWithoutOverrides = factory();
		const resultWithoutOverrides2 = factory();

		expect(resultWithOverrides.name).toBe("custom");
		expect(resultWithoutOverrides.name).toBe("default");
		expect(resultWithoutOverrides).toBe(resultWithoutOverrides2);
		expect(createFn).toHaveBeenCalledTimes(2);
	});

	it("creates cache on first call without overrides", async () => {
		const { createCachedFactory } = await import(
			"@/app/composition/shared/singleton"
		);
		const createFn = vi.fn(() => ({ id: "cached" }));
		const factory = createCachedFactory(createFn);

		const result1 = factory();
		const result2 = factory({ some: "override" } as { some: string });
		const result3 = factory();

		expect(result1.id).toBe("cached");
		expect(result1).toBe(result3);
		expect(result2).not.toBe(result1);
		expect(createFn).toHaveBeenCalledTimes(2);
	});
});
