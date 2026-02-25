/**
 * Content Template Port
 *
 * Interface for template management operations.
 * Abstracts the Twilio Content API behind a domain-focused interface.
 */

import type { E164PhoneNumber, MessageSid } from "@/modules/kernel/domain";
import type {
	ContentSid,
	CreateTemplateInput,
	Template,
	TemplateCategory,
	TemplateSummary,
	WhatsAppNumber,
} from "../../domain";

/**
 * Parameters for sending a template message.
 */
export interface SendTemplateMessageParams {
	to: WhatsAppNumber;
	contentSid: ContentSid;
	contentVariables?: Record<number, string>;
	from?: E164PhoneNumber;
	messagingServiceSid?: string;
}

/**
 * Port interface for WhatsApp template management.
 * Implementations connect to template providers (e.g., Twilio Content API).
 */
export interface ContentTemplatePort {
	/**
	 * Lists all templates with summary information.
	 */
	listTemplates(): Promise<TemplateSummary[]>;

	/**
	 * Gets a single template by SID with full details.
	 * Returns null if not found.
	 */
	getTemplate(sid: ContentSid): Promise<Template | null>;

	/**
	 * Creates a new template.
	 * Returns the created template (in draft status).
	 */
	createTemplate(input: CreateTemplateInput): Promise<Template>;

	/**
	 * Submits a template for WhatsApp approval.
	 * Returns the updated template with pending status.
	 */
	submitForApproval(
		sid: ContentSid,
		category: TemplateCategory,
	): Promise<Template>;

	/**
	 * Deletes a template.
	 * Idempotent - succeeds even if template doesn't exist.
	 */
	deleteTemplate(sid: ContentSid): Promise<void>;

	/**
	 * Sends a template message to a recipient.
	 * Returns the message SID on success.
	 */
	sendTemplateMessage(
		params: SendTemplateMessageParams,
	): Promise<{ messageSid: MessageSid }>;
}
