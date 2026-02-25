/**
 * Send Template Message Use Case
 *
 * Sends a template message to a single recipient.
 */

import type { E164PhoneNumber, MessageSid } from "@/modules/kernel/domain";
import type { TwilioConfig } from "@/modules/whatsapp/config";
import type { ContentSid, WhatsAppNumber } from "../../domain";
import {
	TemplateNotApprovedError,
	TemplateNotFoundError,
	TemplateVariableMappingError,
} from "../../domain";
import type {
	ContentTemplatePort,
	SendTemplateMessageParams,
} from "../ports/content-template-port";

export namespace SendTemplateMessage {
	export interface Params {
		/** Template Content SID */
		contentSid: ContentSid;
		to: WhatsAppNumber;
		/** Variable values keyed by variable index (1, 2, 3...) */
		variables?: Record<number, string>;
	}

	export interface Dependencies {
		templatePort: ContentTemplatePort;
		twilioConfig: TwilioConfig;
	}

	export interface Result {
		messageSid: MessageSid;
		to: WhatsAppNumber;
	}
}

export function findMissingIndices(
	recipientVariables: Record<number, string> | undefined,
	requiredIndices: number[],
): number[] {
	if (recipientVariables === undefined && requiredIndices.length === 0) {
		return [];
	}
	const providedIndices = new Set(
		Object.keys(recipientVariables ?? {}).map(Number),
	);
	return requiredIndices.filter((index) => !providedIndices.has(index));
}

export function buildSendParams(
	base: Pick<SendTemplateMessageParams, "to" | "contentSid">,
	options?: {
		contentVariables?: Record<number, string> | undefined;
		from?: E164PhoneNumber | undefined;
		messagingServiceSid?: string | undefined;
	},
): SendTemplateMessageParams {
	return {
		...base,
		...(options?.contentVariables && {
			contentVariables: options.contentVariables,
		}),
		...(options?.from && { from: options.from }),
		...(options?.messagingServiceSid && {
			messagingServiceSid: options.messagingServiceSid,
		}),
	};
}

export function createSendTemplateMessage(
	dependencies: SendTemplateMessage.Dependencies,
) {
	const { templatePort, twilioConfig } = dependencies;

	return async function sendTemplateMessage(
		params: SendTemplateMessage.Params,
	): Promise<SendTemplateMessage.Result> {
		// Verify the template exists and is approved
		const template = await templatePort.getTemplate(params.contentSid);

		if (!template) {
			throw new TemplateNotFoundError(params.contentSid);
		}

		if (template.approvalStatus !== "approved") {
			throw new TemplateNotApprovedError(
				params.contentSid,
				template.approvalStatus,
			);
		}

		// Validate all variables are provided
		const requiredIndices = template.variables.map((v) => v.index);
		const missingIndices = findMissingIndices(
			params.variables,
			requiredIndices,
		);

		if (missingIndices.length > 0) {
			throw new TemplateVariableMappingError(missingIndices);
		}
		const sendParams = buildSendParams(
			{ to: params.to, contentSid: params.contentSid },
			{
				contentVariables: params.variables,
				from: twilioConfig.whatsappFrom,
				messagingServiceSid: twilioConfig.messagingServiceSid ?? undefined,
			},
		);

		const result = await templatePort.sendTemplateMessage(sendParams);

		return {
			messageSid: result.messageSid,
			to: params.to,
		};
	};
}
