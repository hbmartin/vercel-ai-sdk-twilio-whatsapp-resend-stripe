/**
 * Submit Template Approval Use Case
 *
 * Submits a template for WhatsApp approval.
 */

import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import { createLogger } from "@/modules/kernel/observability";
import type { ContentSid, Template, TemplateCategory } from "../../domain";
import {
	TemplateNotFoundError,
	TemplateNotSubmittableError,
} from "../../domain";
import {
	type TemplateListCacheParams,
	templateListCachePolicy,
} from "../cache/template-list-cache-policy";
import type { ContentTemplatePort } from "../ports/content-template-port";

const logger = createLogger("template.approval");

export namespace SubmitTemplateApproval {
	export interface Params {
		sid: ContentSid;
		category: TemplateCategory;
		/** Reserved for future multi-tenant support */
		accountId?: string;
	}

	export interface Dependencies {
		templatePort: ContentTemplatePort;
		cacheGateway: CacheGateway;
	}

	export type Result = Template;
}

/**
 * Creates a submit template approval use case.
 */
export function createSubmitTemplateApproval(
	dependencies: SubmitTemplateApproval.Dependencies,
) {
	const { templatePort, cacheGateway } = dependencies;

	return async function submitTemplateApproval(
		params: SubmitTemplateApproval.Params,
	): Promise<SubmitTemplateApproval.Result> {
		logger.info({
			event: "template.approval.start",
			details: {
				sid: params.sid,
				category: params.category,
			},
		});

		// First verify the template exists and is in a submittable state
		const existing = await templatePort.getTemplate(params.sid);

		if (!existing) {
			logger.warn({
				event: "template.approval.not_found",
				details: { sid: params.sid },
			});
			throw new TemplateNotFoundError(params.sid);
		}

		// Only draft templates can be submitted
		if (existing.approvalStatus !== "draft") {
			logger.warn({
				event: "template.approval.not_submittable",
				details: {
					sid: params.sid,
					currentStatus: existing.approvalStatus,
				},
			});
			throw new TemplateNotSubmittableError(
				params.sid,
				existing.approvalStatus,
			);
		}

		// Submit for approval
		const template = await templatePort.submitForApproval(
			params.sid,
			params.category,
		);

		logger.info({
			event: "template.approval.success",
			details: {
				sid: template.sid,
				friendlyName: template.friendlyName,
				category: params.category,
				approvalStatus: template.approvalStatus,
			},
		});

		// Invalidate the template list cache
		const cacheParams: TemplateListCacheParams = {};
		if (params.accountId) {
			cacheParams.accountId = params.accountId;
		}
		await cacheGateway.delete(templateListCachePolicy, cacheParams);

		return template;
	};
}
