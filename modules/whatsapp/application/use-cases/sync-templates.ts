/**
 * Sync Templates Use Case
 *
 * Forces a fresh fetch from Twilio and updates the cache.
 * Includes cooldown enforcement to prevent API abuse.
 */

import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { TEMPLATE_LIMITS } from "@/modules/whatsapp/config";
import type { TemplateSummary } from "../../domain";
import { TemplateSyncCooldownError } from "../../domain";
import {
	type TemplateListCacheParams,
	type TemplateSyncTimestampCacheParams,
	templateListCachePolicy,
	templateSyncTimestampCachePolicy,
} from "../cache/template-list-cache-policy";
import type { ContentTemplatePort } from "../ports/content-template-port";

export namespace SyncTemplates {
	export interface Params {
		/** Reserved for future multi-tenant support */
		accountId?: string;
	}

	export interface Dependencies {
		templatePort: ContentTemplatePort;
		cacheGateway: CacheGateway;
		clock: Clock;
	}

	export interface Result {
		templates: TemplateSummary[];
		syncedAt: Date;
	}
}

/**
 * Creates a sync templates use case.
 */
export function createSyncTemplates(dependencies: SyncTemplates.Dependencies) {
	const { templatePort, cacheGateway, clock } = dependencies;

	return async function syncTemplates(
		params: SyncTemplates.Params = {},
	): Promise<SyncTemplates.Result> {
		const now = clock.now();
		const nowMs = now.getTime();

		const timestampCacheParams: TemplateSyncTimestampCacheParams = {};
		if (params.accountId) {
			timestampCacheParams.accountId = params.accountId;
		}

		// Check cooldown
		const lastSyncMs = await cacheGateway.get(
			templateSyncTimestampCachePolicy,
			timestampCacheParams,
		);
		if (lastSyncMs !== null) {
			const elapsedSeconds = Math.floor((nowMs - lastSyncMs) / 1000);
			const remainingSeconds =
				TEMPLATE_LIMITS.syncCooldownSeconds - elapsedSeconds;

			if (remainingSeconds > 0) {
				throw new TemplateSyncCooldownError(remainingSeconds);
			}
		}

		// Fetch fresh templates
		const templates = await templatePort.listTemplates();

		// Update cache
		const listCacheParams: TemplateListCacheParams = {};
		if (params.accountId) {
			listCacheParams.accountId = params.accountId;
		}
		await cacheGateway.set(templateListCachePolicy, listCacheParams, templates);

		// Update last sync timestamp
		await cacheGateway.set(
			templateSyncTimestampCachePolicy,
			timestampCacheParams,
			nowMs,
		);

		return {
			templates,
			syncedAt: now,
		};
	};
}
