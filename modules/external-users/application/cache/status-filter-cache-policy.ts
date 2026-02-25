import { z } from "zod";
import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";

export interface StatusFilterCacheParams {
	listId: string;
	statusId: string;
	statusAttributeSlug: string;
}

export const statusFilterCachePolicy: CachePolicy<
	StatusFilterCacheParams,
	string[]
> = {
	name: "external_users.status_filter_ids",
	ttlSeconds: 60, // Short TTL - status can change
	buildKey: (params) =>
		`external_users:status_filter:${params.listId}:${params.statusAttributeSlug}:${params.statusId}`,
	schema: z.array(z.string()),
	shouldCache: (value) => value !== null && value.length > 0,
};
