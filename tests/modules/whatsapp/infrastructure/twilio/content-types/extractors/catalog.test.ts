import { describe, expect, it } from "vitest";
import { extractCatalogDetails } from "@/modules/whatsapp/infrastructure/twilio/content-types/extractors/catalog";

describe("extractCatalogDetails", () => {
	it("returns undefined when twilio/catalog key is missing", () => {
		expect(
			extractCatalogDetails({ "twilio/text": { body: "hi" } }),
		).toBeUndefined();
	});

	it("returns undefined when content fails schema validation", () => {
		expect(
			extractCatalogDetails({ "twilio/catalog": "not-an-object" }),
		).toBeUndefined();
	});

	it("extracts catalog with catalog_id (snake_case)", () => {
		const result = extractCatalogDetails({
			"twilio/catalog": {
				catalog_id: "cat_123",
				title: "My Catalog",
				subtitle: "Browse items",
			},
		});

		expect(result).toEqual({
			catalogId: "cat_123",
			catalogTitle: "My Catalog",
			catalogSubtitle: "Browse items",
		});
	});

	it("falls back to id when catalog_id is absent", () => {
		const result = extractCatalogDetails({
			"twilio/catalog": {
				id: "cat_fallback",
			},
		});

		expect(result).toEqual({ catalogId: "cat_fallback" });
	});

	it("resolves thumbnail_item_id with snake_case fallback", () => {
		const result = extractCatalogDetails({
			"twilio/catalog": {
				catalog_id: "cat_1",
				thumbnail_item_id: "thumb_1",
			},
		});

		expect(result).toEqual({
			catalogId: "cat_1",
			catalogThumbnailItemId: "thumb_1",
		});
	});

	it("resolves thumbnailItemId camelCase format", () => {
		const result = extractCatalogDetails({
			"twilio/catalog": {
				catalog_id: "cat_1",
				thumbnailItemId: "thumb_camel",
			},
		});

		expect(result).toEqual({
			catalogId: "cat_1",
			catalogThumbnailItemId: "thumb_camel",
		});
	});

	it("resolves dynamic_items (snake_case)", () => {
		const result = extractCatalogDetails({
			"twilio/catalog": {
				catalog_id: "cat_1",
				dynamic_items: "{{dynamic_placeholder}}",
			},
		});

		expect(result).toEqual({
			catalogId: "cat_1",
			catalogDynamicItemsPlaceholder: "{{dynamic_placeholder}}",
		});
	});

	it("resolves dynamicItems (camelCase)", () => {
		const result = extractCatalogDetails({
			"twilio/catalog": {
				catalog_id: "cat_1",
				dynamicItems: "{{camel_placeholder}}",
			},
		});

		expect(result).toEqual({
			catalogId: "cat_1",
			catalogDynamicItemsPlaceholder: "{{camel_placeholder}}",
		});
	});

	it("builds catalog items from items array", () => {
		const result = extractCatalogDetails({
			"twilio/catalog": {
				catalog_id: "cat_1",
				items: [
					{ id: "item_1", sectionTitle: "Section A" },
					{ id: "item_2", section_title: "Section B" },
					{ id: "item_3" },
				],
			},
		});

		expect(result?.catalogStaticItems).toEqual([
			{ id: "item_1", sectionTitle: "Section A" },
			{ id: "item_2", sectionTitle: "Section B" },
			{ id: "item_3" },
		]);
	});

	it("skips items without an id", () => {
		const result = extractCatalogDetails({
			"twilio/catalog": {
				catalog_id: "cat_1",
				items: [
					{ id: "valid_item" },
					{ id: "", sectionTitle: "No ID" },
					{ id: "another_valid" },
				],
			},
		});

		expect(result?.catalogStaticItems).toEqual([
			{ id: "valid_item" },
			{ id: "another_valid" },
		]);
	});

	it("returns empty object when catalog has no meaningful fields", () => {
		const result = extractCatalogDetails({
			"twilio/catalog": {},
		});

		expect(result).toEqual({});
	});

	it("omits catalogStaticItems when items array is empty", () => {
		const result = extractCatalogDetails({
			"twilio/catalog": {
				catalog_id: "cat_1",
				items: [],
			},
		});

		expect(result).toEqual({ catalogId: "cat_1" });
		expect(result?.catalogStaticItems).toBeUndefined();
	});

	it("omits catalogStaticItems when items is undefined", () => {
		const result = extractCatalogDetails({
			"twilio/catalog": {
				catalog_id: "cat_1",
			},
		});

		expect(result).toEqual({ catalogId: "cat_1" });
		expect(result?.catalogStaticItems).toBeUndefined();
	});
});
