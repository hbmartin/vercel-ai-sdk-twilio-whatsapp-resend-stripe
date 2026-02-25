import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";
import {
	type FilterListOptions,
	filterListOptionsSchema,
} from "../ports/external-user-authority";

export interface FilterListOptionsCacheParams {
	listId: string;
}

export const filterListOptionsCachePolicy: CachePolicy<
	FilterListOptionsCacheParams,
	FilterListOptions
> = {
	name: "external_users.filter_list_options",
	ttlSeconds: 300, // 5 minutes
	buildKey: (params) => `external_users:filter_options:${params.listId}`,
	schema: filterListOptionsSchema,
	shouldCache: (value) => value !== null,
};
