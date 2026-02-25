import { describe, expect, it } from "vitest";
import {
	templateListCachePolicy,
	templateSyncTimestampCachePolicy,
} from "@/modules/whatsapp/application/cache/template-list-cache-policy";
import { TEMPLATE_LIMITS } from "@/modules/whatsapp/config";

describe("templateListCachePolicy", () => {
	describe("configuration", () => {
		it("has correct name", () => {
			expect(templateListCachePolicy.name).toBe("whatsapp.templates.list");
		});

		it("uses template cache TTL from config", () => {
			expect(templateListCachePolicy.ttlSeconds).toBe(
				TEMPLATE_LIMITS.cacheListTtlSeconds,
			);
		});

		it("has schema for validation", () => {
			expect(templateListCachePolicy.schema).toBeDefined();
		});
	});

	describe("buildKey", () => {
		it("returns base key when no accountId provided", () => {
			const key = templateListCachePolicy.buildKey({});

			expect(key).toBe("templates:list");
		});

		it("includes accountId in key when provided", () => {
			const key = templateListCachePolicy.buildKey({
				accountId: "account-123",
			});

			expect(key).toBe("templates:list:account-123");
		});

		it("handles empty string accountId", () => {
			const key = templateListCachePolicy.buildKey({ accountId: "" });

			expect(key).toBe("templates:list");
		});
	});

	describe("schema validation", () => {
		it("validates valid template summary array", () => {
			const validData = [
				{
					sid: "HX1234567890abcdef1234567890abcdef",
					friendlyName: "test_template",
					language: "en",
					contentType: "twilio/text",
					approvalStatus: "approved",
					variableCount: 1,
					dateCreated: new Date("2024-01-01").toISOString(),
					dateUpdated: new Date("2024-01-01").toISOString(),
				},
			];

			const result = templateListCachePolicy.schema.safeParse(validData);

			expect(result.success).toBe(true);
		});

		it("validates empty array", () => {
			const result = templateListCachePolicy.schema.safeParse([]);

			expect(result.success).toBe(true);
		});
	});
});

describe("templateSyncTimestampCachePolicy", () => {
	describe("configuration", () => {
		it("has correct name", () => {
			expect(templateSyncTimestampCachePolicy.name).toBe(
				"whatsapp.templates.sync_timestamp",
			);
		});

		it("uses 2x sync cooldown for TTL", () => {
			expect(templateSyncTimestampCachePolicy.ttlSeconds).toBe(
				TEMPLATE_LIMITS.syncCooldownSeconds * 2,
			);
		});

		it("has schema for validation", () => {
			expect(templateSyncTimestampCachePolicy.schema).toBeDefined();
		});
	});

	describe("buildKey", () => {
		it("returns base key when no accountId provided", () => {
			const key = templateSyncTimestampCachePolicy.buildKey({});

			expect(key).toBe("templates:last_sync");
		});

		it("includes accountId in key when provided", () => {
			const key = templateSyncTimestampCachePolicy.buildKey({
				accountId: "account-456",
			});

			expect(key).toBe("templates:last_sync:account-456");
		});

		it("handles empty string accountId", () => {
			const key = templateSyncTimestampCachePolicy.buildKey({ accountId: "" });

			expect(key).toBe("templates:last_sync");
		});
	});

	describe("schema validation", () => {
		it("validates positive timestamp", () => {
			const result =
				templateSyncTimestampCachePolicy.schema.safeParse(1_704_067_200_000);

			expect(result.success).toBe(true);
		});

		it("rejects negative timestamp", () => {
			const result = templateSyncTimestampCachePolicy.schema.safeParse(-1);

			expect(result.success).toBe(false);
		});

		it("rejects zero timestamp", () => {
			const result = templateSyncTimestampCachePolicy.schema.safeParse(0);

			expect(result.success).toBe(false);
		});

		it("rejects non-finite numbers", () => {
			const infinityResult = templateSyncTimestampCachePolicy.schema.safeParse(
				Number.POSITIVE_INFINITY,
			);
			const nanResult = templateSyncTimestampCachePolicy.schema.safeParse(
				Number.NaN,
			);

			expect(infinityResult.success).toBe(false);
			expect(nanResult.success).toBe(false);
		});

		it("rejects non-number values", () => {
			const stringResult =
				templateSyncTimestampCachePolicy.schema.safeParse("1704067200000");

			expect(stringResult.success).toBe(false);
		});
	});
});
