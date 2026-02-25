import { describe, expect, it } from "vitest";
import { ZodError, z } from "zod";
import { queryRowsSchema } from "@/modules/kernel/infrastructure/db/query-rows";

describe("queryRowsSchema", () => {
	const itemSchema = z.object({
		id: z.string(),
		name: z.string(),
	});

	it("parses direct array input", () => {
		const input = [
			{ id: "1", name: "Alice" },
			{ id: "2", name: "Bob" },
		];
		const result = queryRowsSchema(itemSchema).parse(input);

		expect(result).toEqual(input);
	});

	it("parses { rows: [] } input and extracts rows", () => {
		const rows = [
			{ id: "1", name: "Alice" },
			{ id: "2", name: "Bob" },
		];
		const input = { rows };
		const result = queryRowsSchema(itemSchema).parse(input);

		expect(result).toEqual(rows);
	});

	it("handles empty array input", () => {
		const result = queryRowsSchema(itemSchema).parse([]);

		expect(result).toEqual([]);
	});

	it("handles { rows: [] } with empty array", () => {
		const result = queryRowsSchema(itemSchema).parse({ rows: [] });

		expect(result).toEqual([]);
	});

	it("throws ZodError for invalid input (null)", () => {
		expect(() => queryRowsSchema(itemSchema).parse(null)).toThrow(ZodError);
	});

	it("throws ZodError for invalid input (object without rows)", () => {
		expect(() => queryRowsSchema(itemSchema).parse({ data: [] })).toThrow(
			ZodError,
		);
	});

	it("throws ZodError for invalid input (string)", () => {
		expect(() => queryRowsSchema(itemSchema).parse("invalid")).toThrow(
			ZodError,
		);
	});

	it("throws ZodError when array items don't match schema", () => {
		const input = [{ id: "1" }]; // missing 'name'

		expect(() => queryRowsSchema(itemSchema).parse(input)).toThrow(ZodError);
	});

	it("throws ZodError when rows items don't match schema", () => {
		const input = { rows: [{ id: "1" }] }; // missing 'name'

		expect(() => queryRowsSchema(itemSchema).parse(input)).toThrow(ZodError);
	});

	it("provides correct type inference", () => {
		const schema = queryRowsSchema(itemSchema);
		type Result = z.infer<typeof schema>;

		const result: Result = [{ id: "1", name: "Test" }];
		expect(result).toHaveLength(1);
	});
});
