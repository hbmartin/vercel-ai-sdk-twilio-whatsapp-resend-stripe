export type {
	BulkRecipient,
	CreateTemplateOptions,
	CreateTemplateResult,
	DeleteTemplateResult,
	GetTemplateResult,
	ListApprovedTemplatesResult,
	ListTemplatesResult,
	ListUsersForTemplateSendResult,
	SendBulkTemplateMessagesParams,
	SendBulkTemplateMessagesResult,
	SendTemplateMessageParams,
	SendTemplateMessageResult,
	SubmitTemplateApprovalResult,
	SyncTemplatesResult,
	UserForTemplateSend,
} from "./contracts";

export { createTemplate } from "./create-template";
export { deleteTemplate } from "./delete-template";
export { getTemplate } from "./get-template";
export { listApprovedTemplates } from "./list-approved-templates";
export { listTemplates } from "./list-templates";
export { listUsersForTemplateSend } from "./list-users-for-template-send";
export { sendBulkTemplateMessages } from "./send-bulk-template-messages";
export { sendTemplateMessage } from "./send-template-message";
export { submitTemplateApproval } from "./submit-template-approval";
export { syncTemplates } from "./sync-templates";
