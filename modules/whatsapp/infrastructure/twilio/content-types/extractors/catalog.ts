import type { z } from "zod";
import type { TemplateCatalogItem } from "../../../../domain";
import { TwilioCatalogContentSchema } from "../schemas";

export interface CatalogDetails {
	catalogId?: string;
	catalogTitle?: string;
	catalogSubtitle?: string;
	catalogThumbnailItemId?: string;
	catalogStaticItems?: TemplateCatalogItem[];
	catalogDynamicItemsPlaceholder?: string;
}

type CatalogContentData = z.infer<typeof TwilioCatalogContentSchema>;

function resolveCatalogId(data: CatalogContentData) {
	return data.catalog_id ?? data.id;
}

function resolveThumbnailItemId(data: CatalogContentData) {
	return data.thumbnail_item_id ?? data.thumbnailItemId;
}

function resolveDynamicItemsPlaceholder(data: CatalogContentData) {
	return data.dynamic_items ?? data.dynamicItems;
}

function buildCatalogItems(
	items: CatalogContentData["items"],
): TemplateCatalogItem[] {
	if (!items) {
		return [];
	}

	const mapped: TemplateCatalogItem[] = [];
	for (const item of items) {
		if (!item.id) {
			continue;
		}
		const sectionTitle = item.sectionTitle ?? item.section_title;
		if (sectionTitle) {
			mapped.push({ id: item.id, sectionTitle });
		} else {
			mapped.push({ id: item.id });
		}
	}

	return mapped;
}

export function extractCatalogDetails(
	types: Record<string, unknown>,
): CatalogDetails | undefined {
	const content = types["twilio/catalog"];
	if (!content) {
		return;
	}

	const parsed = TwilioCatalogContentSchema.safeParse(content);
	if (!parsed.success) {
		return;
	}

	const data = parsed.data;
	const items = buildCatalogItems(data.items);
	const catalogId = resolveCatalogId(data);
	const thumbnailItemId = resolveThumbnailItemId(data);
	const dynamicItemsPlaceholder = resolveDynamicItemsPlaceholder(data);

	return {
		...(catalogId && { catalogId }),
		...(data.title && { catalogTitle: data.title }),
		...(data.subtitle && { catalogSubtitle: data.subtitle }),
		...(thumbnailItemId && { catalogThumbnailItemId: thumbnailItemId }),
		...(items.length > 0 && { catalogStaticItems: items }),
		...(dynamicItemsPlaceholder && {
			catalogDynamicItemsPlaceholder: dynamicItemsPlaceholder,
		}),
	};
}
