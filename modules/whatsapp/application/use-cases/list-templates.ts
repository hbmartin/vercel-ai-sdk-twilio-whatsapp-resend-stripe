/**
 * List Templates Use Case
 *
 * Retrieves the list of templates with caching support.
 */

import { cacheAside } from "@/modules/kernel/application/cache/cache-aside";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { TemplateSummary } from "../../domain";
import {
	type TemplateListCacheParams,
	templateListCachePolicy,
} from "../cache/template-list-cache-policy";
import type { ContentTemplatePort } from "../ports/content-template-port";

export namespace ListTemplates {
	export interface Params {
		/** Skip cache and fetch fresh data */
		bypassCache?: boolean;
		/** Reserved for future multi-tenant support */
		accountId?: string;
	}

	export interface Dependencies {
		templatePort: ContentTemplatePort;
		cacheGateway: CacheGateway;
	}

	export interface Result {
		templates: TemplateSummary[];
	}
}

/**
 * Creates a list templates use case.
 */
export function createListTemplates(dependencies: ListTemplates.Dependencies) {
	const { templatePort, cacheGateway } = dependencies;

	return async function listTemplates(
		params: ListTemplates.Params = {},
	): Promise<ListTemplates.Result> {
		const cacheParams: TemplateListCacheParams = {};
		if (params.accountId) {
			cacheParams.accountId = params.accountId;
		}

		if (params.bypassCache) {
			const templates = await templatePort.listTemplates();
			// Update cache with fresh data
			await cacheGateway.set(templateListCachePolicy, cacheParams, templates);
			return { templates };
		}

		const templates = await cacheAside({
			cacheGateway,
			policy: templateListCachePolicy,
			params: cacheParams,
			loader: () => templatePort.listTemplates(),
		});

		return {
			templates: templates ?? [],
		};
	};
}
