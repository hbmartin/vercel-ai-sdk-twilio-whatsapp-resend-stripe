/**
 * Delete Template Use Case
 *
 * Deletes a template from Twilio.
 */

import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import { createLogger } from "@/modules/kernel/observability";
import {
	type ContentSid,
	DELETABLE_STATUSES_SET,
	TemplateNotDeletableError,
	TemplateNotFoundError,
} from "../../domain";
import {
	type TemplateListCacheParams,
	templateListCachePolicy,
} from "../cache/template-list-cache-policy";
import type { ContentTemplatePort } from "../ports/content-template-port";

const logger = createLogger("template.delete");

export namespace DeleteTemplate {
	export interface Params {
		sid: ContentSid;
		/** Reserved for future multi-tenant support */
		accountId?: string;
	}

	export interface Dependencies {
		templatePort: ContentTemplatePort;
		cacheGateway: CacheGateway;
	}
}

/**
 * Creates a delete template use case.
 */
export function createDeleteTemplate(
	dependencies: DeleteTemplate.Dependencies,
) {
	const { templatePort, cacheGateway } = dependencies;

	return async function deleteTemplate(
		params: DeleteTemplate.Params,
	): Promise<void> {
		logger.info({
			event: "template.delete.start",
			details: { sid: params.sid },
		});

		// First verify the template exists
		const existing = await templatePort.getTemplate(params.sid);

		if (!existing) {
			logger.warn({
				event: "template.delete.not_found",
				details: { sid: params.sid },
			});
			throw new TemplateNotFoundError(params.sid);
		}

		// Only draft and rejected templates can be deleted
		if (!DELETABLE_STATUSES_SET.has(existing.approvalStatus)) {
			logger.warn({
				event: "template.delete.not_deletable",
				details: {
					sid: params.sid,
					currentStatus: existing.approvalStatus,
				},
			});
			throw new TemplateNotDeletableError(params.sid, existing.approvalStatus);
		}

		// Delete the template
		await templatePort.deleteTemplate(params.sid);

		logger.info({
			event: "template.delete.success",
			details: {
				sid: params.sid,
				friendlyName: existing.friendlyName,
			},
		});

		// Invalidate the template list cache
		const cacheParams: TemplateListCacheParams = {};
		if (params.accountId) {
			cacheParams.accountId = params.accountId;
		}
		await cacheGateway.delete(templateListCachePolicy, cacheParams);
	};
}
