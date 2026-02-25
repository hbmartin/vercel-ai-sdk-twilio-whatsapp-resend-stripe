import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	createDefaultClock,
	createDefaultIdGenerator,
} from "@/modules/kernel/infrastructure/default-ports";

describe("default-ports", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("createDefaultClock", () => {
		it("returns a Clock that provides the current date", () => {
			const clock = createDefaultClock();
			const before = new Date();
			const result = clock.now();
			const after = new Date();

			expect(result).toBeInstanceOf(Date);
			expect(result.getTime()).toBeGreaterThanOrEqual(before.getTime());
			expect(result.getTime()).toBeLessThanOrEqual(after.getTime());
		});

		it("returns different instances on each call", () => {
			const clock = createDefaultClock();
			const first = clock.now();
			const second = clock.now();

			expect(first).not.toBe(second);
		});
	});

	describe("createDefaultIdGenerator", () => {
		it("returns an IdGenerator that generates valid UUIDs", () => {
			const generator = createDefaultIdGenerator();
			const id = generator.generate();

			// UUID v4 format: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
			expect(id).toMatch(
				/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
			);
		});

		it("generates unique IDs on each call", () => {
			const generator = createDefaultIdGenerator();
			const ids = new Set<string>();

			for (let i = 0; i < 100; i++) {
				ids.add(generator.generate());
			}

			expect(ids.size).toBe(100);
		});
	});
});
