import { sleep } from "@/modules/kernel/application/retry";
import type { E164PhoneNumber, MessageSid } from "@/modules/kernel/domain";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import {
	TEMPLATE_LIMITS,
	type TwilioConfig,
	WHATSAPP_LIMITS,
} from "@/modules/whatsapp/config";
import type { ContentSid, Template, WhatsAppNumber } from "../../domain";
import {
	BulkSendLimitExceededError,
	type RecipientVariableFailure,
	TemplateNotApprovedError,
	TemplateNotFoundError,
	TemplateVariableMappingError,
} from "../../domain";
import type { ContentTemplatePort } from "../ports/content-template-port";
import { buildSendParams, findMissingIndices } from "./send-template-message";

export namespace SendBulkTemplateMessages {
	export interface Recipient {
		phone: WhatsAppNumber;
		/** Variable values keyed by variable index */
		variables?: Record<number, string>;
		/** Optional identifier for tracking */
		id?: string;
	}

	export interface Params {
		/** Template Content SID */
		contentSid: ContentSid;
		/** List of recipients */
		recipients: Recipient[];
		/** Progress callback (optional) */
		onProgress?: ((progress: Progress) => void) | undefined;
	}

	export interface Progress {
		sent: number;
		failed: number;
		total: number;
		currentPhone?: string;
	}

	export interface SendResult {
		phone: WhatsAppNumber;
		recipientId?: string;
		success: boolean;
		messageSid?: MessageSid;
		error?: string;
	}

	export interface Dependencies {
		templatePort: ContentTemplatePort;
		twilioConfig: TwilioConfig;
		logger?: Logger | undefined;
	}

	export interface Result {
		sent: number;
		failed: number;
		results: SendResult[];
	}
}

/**
 * Validates that all recipients have the required template variables.
 * Returns an array of failures for recipients missing variables.
 */
function validateRecipientVariables(
	recipients: SendBulkTemplateMessages.Recipient[],
	requiredIndices: number[],
): RecipientVariableFailure[] {
	const failures: RecipientVariableFailure[] = [];

	for (const [index, recipient] of recipients.entries()) {
		const missingIndices = findMissingIndices(
			recipient.variables,
			requiredIndices,
		);

		if (missingIndices.length > 0) {
			const failure: RecipientVariableFailure = {
				recipientIndex: index,
				missingIndices,
			};
			if (recipient.id) {
				failure.recipientId = recipient.id;
			}
			failures.push(failure);
		}
	}

	return failures;
}

/**
 * Fetches and validates that a template exists and is approved.
 * Returns the template or throws appropriate errors.
 */
async function fetchApprovedTemplate(
	templatePort: ContentTemplatePort,
	contentSid: ContentSid,
): Promise<Template> {
	const template = await templatePort.getTemplate(contentSid);

	if (!template) {
		throw new TemplateNotFoundError(contentSid);
	}

	if (template.approvalStatus !== "approved") {
		throw new TemplateNotApprovedError(contentSid, template.approvalStatus);
	}

	return template;
}

/**
 * Sends a template message to a single recipient and returns the result.
 */
async function sendToRecipient(
	templatePort: ContentTemplatePort,
	recipient: SendBulkTemplateMessages.Recipient,
	params: {
		contentSid: ContentSid;
		from: E164PhoneNumber | undefined;
		messagingServiceSid: string | undefined;
		logger: Logger;
	},
): Promise<SendBulkTemplateMessages.SendResult> {
	try {
		const sendParams = buildSendParams(
			{ to: recipient.phone, contentSid: params.contentSid },
			{
				contentVariables: recipient.variables,
				from: params.from,
				messagingServiceSid: params.messagingServiceSid,
			},
		);

		const result = await templatePort.sendTemplateMessage(sendParams);

		const successResult: SendBulkTemplateMessages.SendResult = {
			phone: recipient.phone,
			success: true,
			messageSid: result.messageSid,
		};
		if (recipient.id) {
			successResult.recipientId = recipient.id;
		}
		return successResult;
	} catch (error) {
		// TODO: Queue failed recipient sends for retry.
		params.logger.error({
			event: "whatsapp.bulk_send.recipient_failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error instanceof Error ? error : undefined,
			details: {
				contentSid: params.contentSid,
				phone: recipient.phone,
				recipientId: recipient.id,
			},
		});
		const failResult: SendBulkTemplateMessages.SendResult = {
			phone: recipient.phone,
			success: false,
			error: error instanceof Error ? error.message : "Unknown error",
		};
		if (recipient.id) {
			failResult.recipientId = recipient.id;
		}
		return failResult;
	}
}

function normalizeRecipients(
	recipients: SendBulkTemplateMessages.Recipient[],
): SendBulkTemplateMessages.Recipient[] {
	return recipients.filter(Boolean);
}

function assertBulkRecipientLimit(total: number): void {
	if (total > TEMPLATE_LIMITS.maxBulkRecipients) {
		throw new BulkSendLimitExceededError(
			total,
			TEMPLATE_LIMITS.maxBulkRecipients,
		);
	}
}

function assertRecipientVariablesForTemplate(
	template: Template,
	recipients: SendBulkTemplateMessages.Recipient[],
): void {
	const requiredIndices = template.variables.map((v) => v.index);
	const recipientFailures = validateRecipientVariables(
		recipients,
		requiredIndices,
	);

	if (recipientFailures.length === 0) {
		return;
	}

	const allMissingIndices = [
		...new Set(recipientFailures.flatMap((f) => f.missingIndices)),
	].sort((a, b) => a - b);
	throw new TemplateVariableMappingError(allMissingIndices, recipientFailures);
}

function getBulkSendDelayMs(): number {
	// 1.1 fudge factor to account for network latency and other delays
	return Math.ceil((1000 / WHATSAPP_LIMITS.senderRateLimitPerSecond) * 1.1);
}

async function delayAfterSendIfNeeded(params: {
	index: number;
	total: number;
	delayMs: number;
}): Promise<void> {
	if (params.index < params.total - 1) {
		await sleep(params.delayMs);
	}
}

async function sendBulkToRecipients(params: {
	recipients: SendBulkTemplateMessages.Recipient[];
	templatePort: ContentTemplatePort;
	contentSid: ContentSid;
	twilioConfig: TwilioConfig;
	delayMs: number;
	logger: Logger;
	onProgress?:
		| ((progress: SendBulkTemplateMessages.Progress) => void)
		| undefined;
}): Promise<SendBulkTemplateMessages.Result> {
	const results: SendBulkTemplateMessages.SendResult[] = [];
	let sent = 0;
	let failed = 0;
	const total = params.recipients.length;

	for (const [index, recipient] of params.recipients.entries()) {
		params.onProgress?.({
			sent,
			failed,
			total,
			currentPhone: recipient.phone,
		});

		// biome-ignore lint/performance/noAwaitInLoops: sequential sending required for rate limiting
		const result = await sendToRecipient(params.templatePort, recipient, {
			contentSid: params.contentSid,
			from: params.twilioConfig.whatsappFrom,
			messagingServiceSid: params.twilioConfig.messagingServiceSid ?? undefined,
			logger: params.logger,
		});
		results.push(result);
		if (result.success) {
			sent += 1;
		} else {
			failed += 1;
		}

		await delayAfterSendIfNeeded({
			index,
			total,
			delayMs: params.delayMs,
		});
	}

	params.onProgress?.({
		sent,
		failed,
		total,
	});

	return {
		sent,
		failed,
		results,
	};
}

/**
 * Creates a send bulk template messages use case.
 */
export function createSendBulkTemplateMessages(
	dependencies: SendBulkTemplateMessages.Dependencies,
) {
	const { templatePort, twilioConfig } = dependencies;
	const logger =
		dependencies.logger ?? createLogger("whatsapp.send_bulk_template_messages");

	return async function sendBulkTemplateMessages(
		params: SendBulkTemplateMessages.Params,
	): Promise<SendBulkTemplateMessages.Result> {
		// Filter out falsy entries to ensure sent + failed = total
		const recipients = normalizeRecipients(params.recipients);
		const total = recipients.length;

		// Validate recipient count
		assertBulkRecipientLimit(total);

		// Verify the template exists and is approved
		const template = await fetchApprovedTemplate(
			templatePort,
			params.contentSid,
		);

		// Validate all recipients have required variables
		// TODO: pass and log? this dupes individual send case
		assertRecipientVariablesForTemplate(template, recipients);

		// Calculate delay between sends for rate limiting
		const delayMs = getBulkSendDelayMs();

		return sendBulkToRecipients({
			recipients,
			templatePort,
			contentSid: params.contentSid,
			twilioConfig,
			delayMs,
			logger,
			onProgress: params.onProgress,
		});
	};
}
