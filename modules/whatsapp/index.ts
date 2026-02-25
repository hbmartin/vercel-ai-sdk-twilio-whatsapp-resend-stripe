export {
	type E164PhoneNumber,
	e164PhoneNumberSchema,
	toE164PhoneNumber,
} from "@/modules/kernel/domain";
// Template ports
export type { ContentTemplatePort } from "./application/ports/content-template-port";
export type { DebuggerEventRepository } from "./application/ports/debugger-event-repository";
export type {
	InboundMessageInterceptor,
	InterceptResult,
} from "./application/ports/inbound-message-interceptor";
export type {
	MessageStatusPort,
	TwilioMessageStatusResult,
} from "./application/ports/message-status-port";
// WhatsApp ports
export type { WhatsAppAiResponder } from "./application/ports/whatsapp-ai-responder";
export type {
	WhatsAppCorrelationIds,
	WhatsAppDirection,
	WhatsAppLogFields,
	WhatsAppLogger,
	WhatsAppLogLevel,
} from "./application/ports/whatsapp-logger";
export type {
	SendWhatsAppMessageParams,
	SendWhatsAppMessageResult,
	TwilioErrorMetadata,
	WhatsAppMessenger,
} from "./application/ports/whatsapp-messenger";
export type { WhatsAppWebhookSignatureValidator } from "./application/ports/whatsapp-webhook-validator";
export { createCreatePendingWebhookLog } from "./application/use-cases/create-pending-webhook-log";
// Template use cases
export type { CreateTemplate } from "./application/use-cases/create-template";
export type { DeleteTemplate } from "./application/use-cases/delete-template";
export { createGetDeliveryStatusSummary } from "./application/use-cases/get-delivery-status-summary";
export type { GetTemplate } from "./application/use-cases/get-template";
export { createHandleWhatsAppWebhook } from "./application/use-cases/handle-whatsapp-webhook";
export { createListDebuggerEvents } from "./application/use-cases/list-debugger-events";
export type { ListTemplates } from "./application/use-cases/list-templates";
export { createReconcileDeliveryStatus } from "./application/use-cases/reconcile-delivery-status";
export { createSaveWebhookLog } from "./application/use-cases/save-webhook-log";
export type { SendBulkTemplateMessages } from "./application/use-cases/send-bulk-template-messages";
export type { SendTemplateMessage } from "./application/use-cases/send-template-message";
export {
	type SendTwilioMessage,
	sendTwilioMessage,
} from "./application/use-cases/send-twilio-message";
export type { SubmitTemplateApproval } from "./application/use-cases/submit-template-approval";
export type { SyncTemplates } from "./application/use-cases/sync-templates";
export { createUpdateDeliveryStatus } from "./application/use-cases/update-delivery-status";
export type { TwilioConfig } from "./config";
// Template domain types
// Template validation
export type {
	ContentSid,
	CreateCallToActionTemplateInput,
	CreateCardTemplateInput,
	CreateCarouselTemplateInput,
	CreateCatalogTemplateInput,
	CreateFlowTemplateInput,
	CreateQuickReplyTemplateInput,
	CreateTemplateInput,
	CreateTextTemplateInput,
	DeliveryStatus,
	NamedVariable,
	RecipientVariableFailure,
	Template,
	TemplateApprovalStatus,
	TemplateButton,
	TemplateButtonType,
	TemplateCard,
	TemplateCatalogItem,
	TemplateCategory,
	TemplateContentType,
	TemplateFlow,
	TemplateMedia,
	TemplateSummary,
	TemplateVariable,
	TwilioDebuggerEvent,
	TwilioDebuggerLevel,
	ValidationIssue,
	ValidationResult,
	ValidationSeverity,
} from "./domain";
// Template errors
export {
	asResourceSid,
	asTwilioDebuggerEventId,
	asTwilioSid,
	asUrlString,
	BulkSendLimitExceededError,
	chunkMessageByNewlines,
	combineValidationResults,
	DELETABLE_STATUSES,
	DELIVERY_STATUS_ORDER,
	extractVariables,
	type InboundMessage,
	isContentSid,
	isTemplateCategory,
	maybeAsWhatsAppWaId,
	parseContentSid,
	parseDeliveryStatus,
	type ResourceSid,
	shouldTransition,
	sourceLabel,
	substituteVariables,
	TEMPLATE_APPROVAL_STATUSES,
	TEMPLATE_BUTTON_TYPES,
	TEMPLATE_CATEGORIES,
	TEMPLATE_CONTENT_TYPES,
	TERMINAL_FAILURE_STATUSES,
	TemplateDuplicateNameError,
	TemplateNotApprovedError,
	TemplateNotDeletableError,
	TemplateNotFoundError,
	TemplateNotSubmittableError,
	TemplateSummaryListSchema,
	TemplateSyncCooldownError,
	TemplateValidationError,
	TemplateVariableMappingError,
	TwilioContentApiError,
	type TwilioDebuggerEventId,
	type TwilioSid,
	toBrandedNumber,
	toTemplateSummary,
	toWhatsAppNumber,
	type UrlString,
	validateCallToActionTemplate,
	validateCardTemplate,
	validateCarouselTemplate,
	validateQuickReplyTemplate,
	validateTemplateBody,
	validateTemplateName,
	validateTextTemplate,
	type WhatsAppNumber,
	type WhatsAppWaId,
} from "./domain";
// Template factory
export type {
	ReconcileDeliveryStatusUseCaseDependencies,
	TemplateUseCaseDependencies,
	TemplateUseCases,
	TwilioAlertsUseCaseDependencies,
	TwilioAlertsUseCases,
	WhatsAppUseCaseDependencies,
	WhatsAppUseCases,
} from "./factory";
export {
	createReconcileDeliveryStatusUseCase,
	createTemplateUseCases,
	createTwilioAlertsUseCases,
	createWhatsAppUseCases,
} from "./factory";
