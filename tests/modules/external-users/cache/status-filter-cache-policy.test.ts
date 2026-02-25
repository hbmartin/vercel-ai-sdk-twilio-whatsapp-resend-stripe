import { describe, expect, it } from "vitest";
import { statusFilterCachePolicy } from "@/modules/external-users/application/cache/status-filter-cache-policy";

describe("statusFilterCachePolicy", () => {
	describe("configuration", () => {
		it("has correct name", () => {
			expect(statusFilterCachePolicy.name).toBe(
				"external_users.status_filter_ids",
			);
		});

		it("has 60 second TTL for short-lived status data", () => {
			expect(statusFilterCachePolicy.ttlSeconds).toBe(60);
		});

		it("has schema for validation", () => {
			expect(statusFilterCachePolicy.schema).toBeDefined();
		});

		it("has shouldCache predicate", () => {
			expect(statusFilterCachePolicy.shouldCache).toBeDefined();
		});
	});

	describe("buildKey", () => {
		it("includes listId, statusAttributeSlug, and statusId in key", () => {
			const key = statusFilterCachePolicy.buildKey({
				listId: "list-123",
				statusId: "status-456",
				statusAttributeSlug: "pipeline",
			});

			expect(key).toBe(
				"external_users:status_filter:list-123:pipeline:status-456",
			);
		});

		it("generates unique keys for different statusIds", () => {
			const key1 = statusFilterCachePolicy.buildKey({
				listId: "list-1",
				statusId: "status-1",
				statusAttributeSlug: "target",
			});
			const key2 = statusFilterCachePolicy.buildKey({
				listId: "list-1",
				statusId: "status-2",
				statusAttributeSlug: "target",
			});

			expect(key1).not.toBe(key2);
		});

		it("generates unique keys for different listIds", () => {
			const key1 = statusFilterCachePolicy.buildKey({
				listId: "list-1",
				statusId: "status-1",
				statusAttributeSlug: "target",
			});
			const key2 = statusFilterCachePolicy.buildKey({
				listId: "list-2",
				statusId: "status-1",
				statusAttributeSlug: "target",
			});

			expect(key1).not.toBe(key2);
		});

		it("generates unique keys for different attributeSlugs", () => {
			const key1 = statusFilterCachePolicy.buildKey({
				listId: "list-1",
				statusId: "status-1",
				statusAttributeSlug: "target",
			});
			const key2 = statusFilterCachePolicy.buildKey({
				listId: "list-1",
				statusId: "status-1",
				statusAttributeSlug: "pipeline",
			});

			expect(key1).not.toBe(key2);
		});
	});

	describe("schema validation", () => {
		it("validates valid string array", () => {
			const validData = ["record-1", "record-2", "record-3"];

			const result = statusFilterCachePolicy.schema.safeParse(validData);

			expect(result.success).toBe(true);
		});

		it("validates empty array", () => {
			const validData: string[] = [];

			const result = statusFilterCachePolicy.schema.safeParse(validData);

			expect(result.success).toBe(true);
		});

		it("rejects non-array value", () => {
			const invalidData = "not-an-array";

			const result = statusFilterCachePolicy.schema.safeParse(invalidData);

			expect(result.success).toBe(false);
		});

		it("rejects array with non-string elements", () => {
			const invalidData = [1, 2, 3];

			const result = statusFilterCachePolicy.schema.safeParse(invalidData);

			expect(result.success).toBe(false);
		});
	});

	describe("shouldCache", () => {
		it("returns true for non-empty array", () => {
			const value = ["record-1", "record-2"];

			expect(statusFilterCachePolicy.shouldCache?.(value)).toBe(true);
		});

		it("returns false for empty array", () => {
			const value: string[] = [];

			expect(statusFilterCachePolicy.shouldCache?.(value)).toBe(false);
		});

		it("returns false for null", () => {
			expect(statusFilterCachePolicy.shouldCache?.(null)).toBe(false);
		});
	});
});
