import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createDefaultClock,
	createDefaultIdGenerator,
} from "@/modules/kernel/infrastructure/default-ports";

describe("default-ports", () => {
	describe("createDefaultClock", () => {
		it("returns a clock with a now function", () => {
			const clock = createDefaultClock();

			expect(clock).toHaveProperty("now");
			expect(typeof clock.now).toBe("function");
		});

		it("returns a Date when calling now()", () => {
			const clock = createDefaultClock();
			const result = clock.now();

			expect(result).toBeInstanceOf(Date);
		});

		it("returns the current time", () => {
			const before = new Date();
			const clock = createDefaultClock();
			const result = clock.now();
			const after = new Date();

			expect(result.getTime()).toBeGreaterThanOrEqual(before.getTime());
			expect(result.getTime()).toBeLessThanOrEqual(after.getTime());
		});
	});

	describe("createDefaultIdGenerator", () => {
		it("returns an id generator with a generate function", () => {
			const idGenerator = createDefaultIdGenerator();

			expect(idGenerator).toHaveProperty("generate");
			expect(typeof idGenerator.generate).toBe("function");
		});

		it("returns a string when calling generate()", () => {
			const idGenerator = createDefaultIdGenerator();
			const result = idGenerator.generate();

			expect(typeof result).toBe("string");
		});

		it("returns unique ids on successive calls", () => {
			const idGenerator = createDefaultIdGenerator();
			const id1 = idGenerator.generate();
			const id2 = idGenerator.generate();
			const id3 = idGenerator.generate();

			expect(id1).not.toBe(id2);
			expect(id2).not.toBe(id3);
			expect(id1).not.toBe(id3);
		});
	});

	describe("getDefaultClock", () => {
		beforeEach(() => {
			vi.resetModules();
		});

		afterEach(() => {
			vi.resetModules();
		});

		it("returns a clock instance", async () => {
			const { getDefaultClock } = await import(
				"@/modules/kernel/infrastructure/default-ports"
			);
			const clock = getDefaultClock();

			expect(clock).toHaveProperty("now");
			expect(typeof clock.now).toBe("function");
		});

		it("returns the same cached instance on subsequent calls", async () => {
			const { getDefaultClock } = await import(
				"@/modules/kernel/infrastructure/default-ports"
			);
			const clock1 = getDefaultClock();
			const clock2 = getDefaultClock();

			expect(clock1).toBe(clock2);
		});
	});
});
