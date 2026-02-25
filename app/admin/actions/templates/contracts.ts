import type { NormalizedEmail } from "@/modules/kernel";
import type {
	E164PhoneNumber,
	MessageSid,
	UserId,
} from "@/modules/kernel/domain";
import type {
	Template,
	TemplateSummary,
	ValidationIssue,
	WhatsAppNumber,
} from "@/modules/whatsapp";
import type { ActionResult } from "../auth-utils";

// ============================================================================
// Input Types
// ============================================================================

export interface CreateTemplateOptions {
	acknowledgeWarnings?: boolean;
	/** If true, automatically submit for WhatsApp approval after creation */
	autoSubmitApproval?: boolean;
}

export interface SendTemplateMessageParams {
	contentSid: string;
	to: WhatsAppNumber;
	variables?: Record<number, string>;
}

export interface BulkRecipient {
	phone: WhatsAppNumber;
	variables?: Record<number, string>;
	id?: string;
}

export interface SendBulkTemplateMessagesParams {
	contentSid: string;
	recipients: BulkRecipient[];
}

// ============================================================================
// Result Types
// ============================================================================

export type ListTemplatesResult = ActionResult<{
	templates: TemplateSummary[];
}>;

export type SyncTemplatesResult = ActionResult<{
	templates: TemplateSummary[];
	syncedAt: Date;
}>;

export type GetTemplateResult = ActionResult<{
	template: Template;
}>;

export type CreateTemplateResult = ActionResult<{
	template: Template;
	warnings: ValidationIssue[];
	submittedForApproval: boolean;
	/** Error message if auto-submit failed (template was still created) */
	autoSubmitError?: string | undefined;
}>;

export type SubmitTemplateApprovalResult = ActionResult<{
	template: Template;
}>;

export type DeleteTemplateResult = ActionResult<void>;

export type SendTemplateMessageResult = ActionResult<{
	messageSid: MessageSid;
	to: WhatsAppNumber;
}>;

export type SendBulkTemplateMessagesResult = ActionResult<{
	sent: number;
	failed: number;
	results: Array<{
		phone: WhatsAppNumber;
		recipientId?: string;
		success: boolean;
		messageSid?: MessageSid;
		error?: string;
	}>;
}>;

export type ListApprovedTemplatesResult = ActionResult<{
	templates: TemplateSummary[];
}>;

export interface UserForTemplateSend {
	id: UserId;
	email: NormalizedEmail;
	phone: E164PhoneNumber;
}

export type ListUsersForTemplateSendResult = ActionResult<{
	users: UserForTemplateSend[];
}>;
