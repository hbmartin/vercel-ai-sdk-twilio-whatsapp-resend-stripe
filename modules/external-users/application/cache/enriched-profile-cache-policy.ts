import { z } from "zod";
import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";
import type { EnrichedExternalProfile } from "../ports/external-user-authority";

export interface EnrichedProfileCacheParams {
	externalRef: string;
}

export const enrichedProfileCachePolicy: CachePolicy<
	EnrichedProfileCacheParams,
	EnrichedExternalProfile
> = {
	name: "external_users.enriched_profile",
	ttlSeconds: 3600, // 1 hour
	buildKey: (params) =>
		`external_users:enriched_profile:${encodeURIComponent(params.externalRef)}`,
	schema: z.record(z.string(), z.string()),
	shouldCache: (value) => value !== null,
};
