import type { EmailStatus, EmailStatusRecord } from "../../domain";

export interface RecordSendAttemptParams {
	externalId?: string | undefined;
	status: EmailStatus;
	metadata?: Record<string, unknown> | undefined;
}

export interface UpsertStatusByExternalIdParams {
	externalId: string;
	status: EmailStatus;
	metadata?: Record<string, unknown>;
}

export interface ListRecentEmailStatusesParams {
	limit: number;
	status?: EmailStatus | undefined;
}

export interface CountEmailStatusByStatusParams {
	since: Date;
}

export interface EmailStatusRepository {
	recordSendAttempt(
		params: RecordSendAttemptParams,
	): Promise<EmailStatusRecord>;
	upsertStatusByExternalId(
		params: UpsertStatusByExternalIdParams,
	): Promise<EmailStatusRecord>;
	listRecent(
		params: ListRecentEmailStatusesParams,
	): Promise<EmailStatusRecord[]>;
	countByStatus(
		params: CountEmailStatusByStatusParams,
	): Promise<Record<EmailStatus, number>>;
}
