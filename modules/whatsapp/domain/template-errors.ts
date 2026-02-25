/**
 * WhatsApp Template Domain Errors
 *
 * Error classes for template-related failures.
 * All errors extend AppError for consistent HTTP mapping.
 */

import { AppError } from "@/modules/kernel/domain";
import type { ContentSid, TemplateApprovalStatus } from "./template";
import type { ValidationIssue } from "./template-validation";

/**
 * Template not found by SID.
 */
export class TemplateNotFoundError extends AppError {
	constructor(sid: ContentSid | string) {
		super({
			code: "template:not_found",
			message: `Template not found: ${sid}`,
			category: "not_found",
			details: { sid },
		});
		this.name = "TemplateNotFoundError";
	}
}

/**
 * Template validation failed with blocking errors.
 */
export class TemplateValidationError extends AppError {
	readonly issues: ValidationIssue[];

	constructor(issues: ValidationIssue[]) {
		const errorMessages = issues
			.filter((i) => i.severity === "error")
			.map((i) => i.message);
		super({
			code: "template:validation_failed",
			message: `Template validation failed: ${errorMessages.join("; ")}`,
			category: "bad_request",
			details: { issues },
		});
		this.name = "TemplateValidationError";
		this.issues = issues;
	}
}

/**
 * Template cannot be submitted for approval in its current state.
 */
export class TemplateNotSubmittableError extends AppError {
	constructor(sid: ContentSid | string, currentStatus: TemplateApprovalStatus) {
		super({
			code: "template:not_submittable",
			message: `Template ${sid} cannot be submitted for approval. Current status: ${currentStatus}`,
			category: "bad_request",
			details: { sid, currentStatus },
		});
		this.name = "TemplateNotSubmittableError";
	}
}

/**
 * Template cannot be deleted in its current state.
 */
export class TemplateNotDeletableError extends AppError {
	constructor(sid: ContentSid | string, currentStatus: TemplateApprovalStatus) {
		super({
			code: "template:not_deletable",
			message: `Template ${sid} cannot be deleted. Current status: ${currentStatus}`,
			category: "bad_request",
			details: { sid, currentStatus },
		});
		this.name = "TemplateNotDeletableError";
	}
}

/**
 * Template cannot be used for sending (not approved).
 */
export class TemplateNotApprovedError extends AppError {
	constructor(sid: ContentSid | string, currentStatus: TemplateApprovalStatus) {
		super({
			code: "template:not_approved",
			message: `Template ${sid} is not approved for sending. Current status: ${currentStatus}`,
			category: "bad_request",
			details: { sid, currentStatus },
		});
		this.name = "TemplateNotApprovedError";
	}
}

/**
 * Template name already exists.
 */
export class TemplateDuplicateNameError extends AppError {
	constructor(friendlyName: string) {
		super({
			code: "template:duplicate_name",
			message: `A template with the name "${friendlyName}" already exists.`,
			category: "conflict",
			details: { friendlyName },
		});
		this.name = "TemplateDuplicateNameError";
	}
}

/**
 * Sync operation is rate-limited (cooldown not elapsed).
 */
export class TemplateSyncCooldownError extends AppError {
	readonly remainingSeconds: number;

	constructor(remainingSeconds: number) {
		super({
			code: "template:sync_cooldown",
			message: `Template sync is on cooldown. Please wait ${remainingSeconds} seconds.`,
			category: "rate_limit",
			details: { remainingSeconds },
		});
		this.name = "TemplateSyncCooldownError";
		this.remainingSeconds = remainingSeconds;
	}
}

/**
 * Bulk send exceeds maximum recipient limit.
 */
export class BulkSendLimitExceededError extends AppError {
	constructor(requestedCount: number, maxAllowed: number) {
		super({
			code: "template:bulk_send_limit",
			message: `Bulk send request for ${requestedCount} recipients exceeds the maximum of ${maxAllowed}.`,
			category: "bad_request",
			details: { requestedCount, maxAllowed },
		});
		this.name = "BulkSendLimitExceededError";
	}
}

/**
 * Per-recipient variable mapping failure for bulk operations.
 */
export interface RecipientVariableFailure {
	/** Recipient identifier (if provided) */
	recipientId?: string;
	/** Index in the recipients array (0-based) */
	recipientIndex: number;
	/** Variable indices that are missing */
	missingIndices: number[];
}

/**
 * Variable mapping is incomplete (not all variables have values).
 * Supports both single-recipient errors (missingIndices only) and
 * bulk operation errors (aggregated per-recipient failures).
 */
export class TemplateVariableMappingError extends AppError {
	/** Per-recipient failures for bulk operations */
	readonly recipientFailures?: RecipientVariableFailure[];

	constructor(
		missingIndices: number[],
		recipientFailures?: RecipientVariableFailure[],
	) {
		const message = recipientFailures
			? `Missing template variables for ${recipientFailures.length} recipient(s): ${recipientFailures
					.map(
						(f) =>
							`${f.recipientId ? `[${f.recipientId}]` : `[index ${f.recipientIndex}]`}: ${f.missingIndices.map((i) => `{{${i}}}`).join(", ")}`,
					)
					.join("; ")}`
			: `Missing values for template variables: ${missingIndices.map((i) => `{{${i}}}`).join(", ")}`;

		super({
			code: "template:variable_mapping_incomplete",
			message,
			category: "bad_request",
			details: recipientFailures
				? { missingIndices, recipientFailures }
				: { missingIndices },
		});
		this.name = "TemplateVariableMappingError";
		if (recipientFailures) {
			this.recipientFailures = recipientFailures;
		}
	}
}

/**
 * Twilio Content API error wrapper.
 */
export class TwilioContentApiError extends AppError {
	readonly twilioCode?: number;
	readonly twilioMoreInfo?: string;

	constructor(params: {
		message: string;
		twilioCode?: number;
		twilioMoreInfo?: string;
		cause?: string;
	}) {
		super({
			code: "template:twilio_api_error",
			message: params.message,
			category: "system",
			cause: params.cause,
			details: {
				twilioCode: params.twilioCode,
				twilioMoreInfo: params.twilioMoreInfo,
			},
		});
		this.name = "TwilioContentApiError";
		if (params.twilioCode !== undefined) {
			this.twilioCode = params.twilioCode;
		}
		if (params.twilioMoreInfo !== undefined) {
			this.twilioMoreInfo = params.twilioMoreInfo;
		}
	}
}
