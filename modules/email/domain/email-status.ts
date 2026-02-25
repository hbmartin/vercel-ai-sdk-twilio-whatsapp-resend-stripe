import { ensureNonEmptyId, IdValidationError } from "@/modules/kernel/domain";

declare const EmailStatusRecordIdBrand: unique symbol;

export type EmailStatusRecordId = string & {
	readonly [EmailStatusRecordIdBrand]: typeof EmailStatusRecordIdBrand;
};

export const EMAIL_STATUSES = [
	"bounced",
	"clicked",
	"complained",
	"delivered",
	"delivery_delayed",
	"failed",
	"opened",
	"received",
	"scheduled",
	"sent",
	"suppressed",
] as const;

export type EmailStatus = (typeof EMAIL_STATUSES)[number];

export type EmailStatusSummary = Record<EmailStatus, number>;

export interface EmailStatusRecord {
	id: EmailStatusRecordId;
	externalId?: string;
	status: EmailStatus;
	metadata?: Record<string, unknown>;
	createdAt: Date;
	lastUpdatedAt: Date;
}

const EMAIL_STATUS_SET: ReadonlySet<string> = new Set(EMAIL_STATUSES);

export function asEmailStatus(value: string): EmailStatus {
	if (!EMAIL_STATUS_SET.has(value)) {
		throw new IdValidationError(
			"EmailStatus",
			value,
			`Invalid EmailStatus: "${value}". Must be one of: ${EMAIL_STATUSES.join(", ")}`,
		);
	}
	return value as EmailStatus;
}

export function asEmailStatusRecordId(id: string): EmailStatusRecordId {
	ensureNonEmptyId(id, "EmailStatusRecordId");
	return id as EmailStatusRecordId;
}
