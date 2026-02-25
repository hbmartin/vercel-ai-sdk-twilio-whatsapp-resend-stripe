/**
 * Template List Cache Policy
 *
 * Caches the template list to reduce Twilio API calls.
 * Uses a moderate TTL with manual sync capability.
 */

import { z } from "zod";
import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";
import { TEMPLATE_LIMITS } from "@/modules/whatsapp/config";
import { type TemplateSummary, TemplateSummaryListSchema } from "../../domain";

/**
 * Cache params - currently no parameters as we cache all templates.
 * Could be extended for per-account caching in multi-tenant scenarios.
 */
export interface TemplateListCacheParams {
	/** Reserved for future multi-tenant support */
	accountId?: string;
}

/**
 * Cache policy for template list.
 */
export const templateListCachePolicy: CachePolicy<
	TemplateListCacheParams,
	TemplateSummary[]
> = {
	name: "whatsapp.templates.list",
	ttlSeconds: TEMPLATE_LIMITS.cacheListTtlSeconds,
	buildKey: (params) =>
		params.accountId ? `templates:list:${params.accountId}` : "templates:list",
	schema: TemplateSummaryListSchema,
};

/**
 * Zod schema for sync timestamp validation.
 */
const SyncTimestampSchema = z.number().finite().positive();

/**
 * Cache params for sync timestamp.
 */
export interface TemplateSyncTimestampCacheParams {
	/** Reserved for future multi-tenant support */
	accountId?: string;
}

/**
 * Cache policy for last sync timestamp (used for cooldown enforcement).
 */
export const templateSyncTimestampCachePolicy: CachePolicy<
	TemplateSyncTimestampCacheParams,
	number
> = {
	name: "whatsapp.templates.sync_timestamp",
	ttlSeconds: TEMPLATE_LIMITS.syncCooldownSeconds * 2, // 2x cooldown for safety
	buildKey: (params) =>
		params.accountId
			? `templates:last_sync:${params.accountId}`
			: "templates:last_sync",
	schema: SyncTimestampSchema,
};
