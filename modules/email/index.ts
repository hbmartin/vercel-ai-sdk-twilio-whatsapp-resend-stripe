export type {
	EmailGateway,
	SendEmailParams,
	SendEmailResult,
} from "./application/ports/email-gateway";
export type { EmailStatusRepository } from "./application/ports/email-status-repository";
export {
	asEmailId,
	EMAIL_STATUSES,
	type EmailId,
	EmailNotConfiguredError,
	EmailSendFailedError,
	type EmailStatus,
	type EmailStatusRecord,
	type EmailStatusRecordId,
	type EmailStatusSummary,
} from "./domain";
export {
	IntroductionEmailTemplate,
	IntroRequestAdminNotificationEmailTemplate,
	InviteEmailTemplate,
	MutualIntroductionEmailTemplate,
	TestEmailTemplate,
	WelcomeEmailTemplate,
} from "./templates";
