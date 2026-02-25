import { describe, expect, it } from "vitest";
import { createRecord } from "@/modules/kernel/utils/record";

describe("createRecord", () => {
	it("creates a record from an array of keys and a mapping function", () => {
		const keys = ["a", "b", "c"] as const;
		const result = createRecord(keys, (key) => key.toUpperCase());

		expect(result).toEqual({
			a: "A",
			b: "B",
			c: "C",
		});
	});

	it("creates a record with computed values", () => {
		const keys = ["one", "two", "three"] as const;
		const result = createRecord(keys, (key) => key.length);

		expect(result).toEqual({
			one: 3,
			two: 3,
			three: 5,
		});
	});

	it("handles empty keys array", () => {
		const keys: readonly string[] = [];
		const result = createRecord(keys, (key) => key);

		expect(result).toEqual({});
	});

	it("handles single key", () => {
		const keys = ["only"] as const;
		const result = createRecord(keys, () => 42);

		expect(result).toEqual({ only: 42 });
	});

	it("provides correct key to mapping function", () => {
		const keys = ["first", "second"] as const;
		const receivedKeys: string[] = [];

		createRecord(keys, (key) => {
			receivedKeys.push(key);
			return key;
		});

		expect(receivedKeys).toEqual(["first", "second"]);
	});

	it("can create records with object values", () => {
		const keys = ["user", "admin"] as const;
		const result = createRecord(keys, (key) => ({
			role: key,
			active: key === "admin",
		}));

		expect(result).toEqual({
			user: { role: "user", active: false },
			admin: { role: "admin", active: true },
		});
	});

	it("can create records with array values", () => {
		const keys = ["x", "y"] as const;
		const result = createRecord(keys, (key) => [key, key]);

		expect(result).toEqual({
			x: ["x", "x"],
			y: ["y", "y"],
		});
	});
});
