import { describe, expect, it } from "vitest";
import { filterListOptionsCachePolicy } from "@/modules/external-users/application/cache/filter-list-options-cache-policy";

describe("filterListOptionsCachePolicy", () => {
	describe("configuration", () => {
		it("has correct name", () => {
			expect(filterListOptionsCachePolicy.name).toBe(
				"external_users.filter_list_options",
			);
		});

		it("has 5 minute TTL", () => {
			expect(filterListOptionsCachePolicy.ttlSeconds).toBe(300);
		});

		it("has schema for validation", () => {
			expect(filterListOptionsCachePolicy.schema).toBeDefined();
		});

		it("has shouldCache predicate", () => {
			expect(filterListOptionsCachePolicy.shouldCache).toBeDefined();
		});
	});

	describe("buildKey", () => {
		it("includes listId in key", () => {
			const key = filterListOptionsCachePolicy.buildKey({
				listId: "list-123",
			});

			expect(key).toBe("external_users:filter_options:list-123");
		});

		it("generates unique keys for different listIds", () => {
			const key1 = filterListOptionsCachePolicy.buildKey({ listId: "list-1" });
			const key2 = filterListOptionsCachePolicy.buildKey({ listId: "list-2" });

			expect(key1).not.toBe(key2);
		});
	});

	describe("schema validation", () => {
		it("validates valid filter list options", () => {
			const validData = {
				attributeId: "attr-123",
				attributeSlug: "target",
				statuses: [
					{ id: "status-1", title: "Active" },
					{ id: "status-2", title: "Inactive" },
				],
			};

			const result = filterListOptionsCachePolicy.schema.safeParse(validData);

			expect(result.success).toBe(true);
		});

		it("validates empty statuses array", () => {
			const validData = {
				attributeId: "attr-123",
				attributeSlug: "target",
				statuses: [],
			};

			const result = filterListOptionsCachePolicy.schema.safeParse(validData);

			expect(result.success).toBe(true);
		});

		it("rejects missing attributeId", () => {
			const invalidData = {
				attributeSlug: "target",
				statuses: [{ id: "status-1", title: "Active" }],
			};

			const result = filterListOptionsCachePolicy.schema.safeParse(invalidData);

			expect(result.success).toBe(false);
		});

		it("rejects missing attributeSlug", () => {
			const invalidData = {
				attributeId: "attr-123",
				statuses: [{ id: "status-1", title: "Active" }],
			};

			const result = filterListOptionsCachePolicy.schema.safeParse(invalidData);

			expect(result.success).toBe(false);
		});

		it("rejects missing statuses", () => {
			const invalidData = {
				attributeId: "attr-123",
				attributeSlug: "target",
			};

			const result = filterListOptionsCachePolicy.schema.safeParse(invalidData);

			expect(result.success).toBe(false);
		});

		it("rejects invalid status shape", () => {
			const invalidData = {
				attributeId: "attr-123",
				attributeSlug: "target",
				statuses: [{ id: "status-1" }], // missing title
			};

			const result = filterListOptionsCachePolicy.schema.safeParse(invalidData);

			expect(result.success).toBe(false);
		});
	});

	describe("shouldCache", () => {
		it("returns true for valid filter list options", () => {
			const value = {
				attributeId: "attr-123",
				attributeSlug: "target",
				statuses: [{ id: "status-1", title: "Active" }],
			};

			expect(filterListOptionsCachePolicy.shouldCache?.(value)).toBe(true);
		});

		it("returns false for null", () => {
			expect(filterListOptionsCachePolicy.shouldCache?.(null)).toBe(false);
		});
	});
});
