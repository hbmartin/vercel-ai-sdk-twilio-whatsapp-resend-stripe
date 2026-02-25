import type {
	PendingLogOutcome,
	WebhookLogRepository,
} from "@/modules/webhooks";
import {
	type InboundMessage,
	sourceLabel,
	toE164PhoneNumber,
} from "../../domain";

export namespace CreatePendingWebhookLog {
	export interface Params {
		requestUrl: string;
		payload: InboundMessage;
	}
}

export interface CreatePendingWebhookLogDependencies {
	webhookLogRepository: WebhookLogRepository;
}

export function createCreatePendingWebhookLog(
	dependencies: CreatePendingWebhookLogDependencies,
) {
	return function createPendingWebhookLog(
		params: CreatePendingWebhookLog.Params,
	): Promise<PendingLogOutcome> {
		const payload: Record<string, unknown> = {
			messageSid: params.payload.messageSid,
			fromNumber: params.payload.fromNumber,
			toNumber: params.payload.toNumber,
			body: params.payload.body,
			profileName: params.payload.profileName,
			waId: params.payload.waId,
			numMedia: params.payload.numMedia,
			attachments: params.payload.attachments,
		};

		return dependencies.webhookLogRepository.createPending({
			source: sourceLabel,
			requestUrl: params.requestUrl,
			messageSid: params.payload.messageSid,
			fromNumber: toE164PhoneNumber(params.payload.fromNumber),
			toNumber: toE164PhoneNumber(params.payload.toNumber),
			payload,
		});
	};
}
