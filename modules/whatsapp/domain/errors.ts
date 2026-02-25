/**
 * WhatsApp Domain Errors
 *
 * Error classes for WhatsApp-related failures.
 * All errors extend AppError for consistent HTTP mapping.
 */

import type { MessageSid } from "@/modules/kernel/domain";
import { AppError } from "@/modules/kernel/domain";

type WebhookClaimFailureReason =
	| "already_processing"
	| "already_processed"
	| "already_claimed"
	| "processing_error"
	| "not_found"
	| "db_error";

/**
 * WhatsApp WaId is invalid (empty or malformed).
 */
export class InvalidWhatsAppWaIdError extends AppError {
	constructor(reason: string) {
		super({
			code: "whatsapp:invalid_waid",
			message: `Invalid WhatsApp WaId: ${reason}`,
			category: "bad_request",
			details: { reason },
		});
		this.name = "InvalidWhatsAppWaIdError";
	}
}

export interface MediaMigrationErrorContext {
	messageId: string;
	url: string;
}

/**
 * Media migration failed (fetching from Twilio or storing to blob storage).
 */
export class MediaMigrationError extends AppError {
	readonly context: MediaMigrationErrorContext;

	constructor(
		message: string,
		context: MediaMigrationErrorContext,
		cause?: unknown,
	) {
		super({
			code: "whatsapp:media_migration_failed",
			message,
			category: "system",
			cause,
			details: { messageId: context.messageId, url: context.url },
		});
		this.name = "MediaMigrationError";
		this.context = context;
	}
}

export interface AudioTranscriptionErrorContext {
	messageId: string;
	attachmentUrl: string;
}

/**
 * Audio transcription failed (fetching audio or transcribing via AI).
 */
export class AudioTranscriptionError extends AppError {
	readonly context: AudioTranscriptionErrorContext;

	constructor(
		message: string,
		context: AudioTranscriptionErrorContext,
		cause?: unknown,
	) {
		super({
			code: "whatsapp:audio_transcription_failed",
			message,
			category: "system",
			cause,
			details: { messageId: context.messageId, url: context.attachmentUrl },
		});
		this.name = "AudioTranscriptionError";
		this.context = context;
	}
}

export class WebhookClaimFailedError extends AppError {
	constructor(params: {
		reason: WebhookClaimFailureReason;
		messageSid: MessageSid;
	}) {
		super({
			code: "whatsapp:webhook_claim_failed",
			message: `Failed to claim webhook for processing: ${params.reason}`,
			category: "system",
			details: { reason: params.reason, messageSid: params.messageSid },
		});
		this.name = "WebhookClaimFailedError";
	}
}

export class InboundUserNotFoundError extends AppError {
	constructor(params: { normalizedFrom: string; rawFrom: string }) {
		super({
			code: "not_found:user",
			message: `User not found for phone: ${params.normalizedFrom} (normalized from ${params.rawFrom})`,
			category: "not_found",
			details: {
				normalizedFrom: params.normalizedFrom,
				rawFrom: params.rawFrom,
			},
		});
		this.name = "InboundUserNotFoundError";
	}
}
