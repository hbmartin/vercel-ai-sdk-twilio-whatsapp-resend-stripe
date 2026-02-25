import { describe, expect, it } from "vitest";
import { AppError } from "@/modules/kernel/domain/errors";
import {
	AudioTranscriptionError,
	InboundUserNotFoundError,
	InvalidWhatsAppWaIdError,
	MediaMigrationError,
	WebhookClaimFailedError,
} from "@/modules/whatsapp/domain/errors";

describe("whatsapp domain errors", () => {
	describe("InvalidWhatsAppWaIdError", () => {
		it("extends AppError", () => {
			const error = new InvalidWhatsAppWaIdError("cannot be empty");
			expect(error).toBeInstanceOf(AppError);
		});

		it("has correct error code", () => {
			const error = new InvalidWhatsAppWaIdError("cannot be empty");
			expect(error.code).toBe("whatsapp:invalid_waid");
		});

		it("has bad_request category", () => {
			const error = new InvalidWhatsAppWaIdError("cannot be empty");
			expect(error.category).toBe("bad_request");
		});

		it("includes reason in message", () => {
			const error = new InvalidWhatsAppWaIdError("cannot be empty");
			expect(error.message).toBe("Invalid WhatsApp WaId: cannot be empty");
		});

		it("includes reason in details", () => {
			const error = new InvalidWhatsAppWaIdError("cannot be empty");
			expect(error.details).toEqual({ reason: "cannot be empty" });
		});

		it("has correct name", () => {
			const error = new InvalidWhatsAppWaIdError("cannot be empty");
			expect(error.name).toBe("InvalidWhatsAppWaIdError");
		});

		it("works with different reasons", () => {
			const error = new InvalidWhatsAppWaIdError("invalid format");
			expect(error.message).toBe("Invalid WhatsApp WaId: invalid format");
			expect(error.details).toEqual({ reason: "invalid format" });
		});
	});

	describe("MediaMigrationError", () => {
		const context = {
			messageId: "msg-123",
			url: "https://api.twilio.com/media/ME123",
		};

		it("extends AppError", () => {
			const error = new MediaMigrationError("Migration failed", context);
			expect(error).toBeInstanceOf(AppError);
		});

		it("has correct error code", () => {
			const error = new MediaMigrationError("Migration failed", context);
			expect(error.code).toBe("whatsapp:media_migration_failed");
		});

		it("has system category", () => {
			const error = new MediaMigrationError("Migration failed", context);
			expect(error.category).toBe("system");
		});

		it("has correct name", () => {
			const error = new MediaMigrationError("Migration failed", context);
			expect(error.name).toBe("MediaMigrationError");
		});

		it("stores context", () => {
			const error = new MediaMigrationError("Migration failed", context);
			expect(error.context).toEqual(context);
		});

		it("includes context in details", () => {
			const error = new MediaMigrationError("Migration failed", context);
			expect(error.details).toEqual({
				messageId: context.messageId,
				url: context.url,
			});
		});

		it("preserves custom message", () => {
			const error = new MediaMigrationError("Custom error message", context);
			expect(error.message).toBe("Custom error message");
		});

		it("preserves cause", () => {
			const cause = new Error("Original error");
			const error = new MediaMigrationError("Migration failed", context, cause);
			expect(error.cause).toBe(cause);
		});
	});

	describe("AudioTranscriptionError", () => {
		const context = {
			messageId: "msg-456",
			attachmentUrl: "https://blob.vercel-storage.com/audio.ogg",
		};

		it("extends AppError", () => {
			const error = new AudioTranscriptionError(
				"Transcription failed",
				context,
			);
			expect(error).toBeInstanceOf(AppError);
		});

		it("has correct error code", () => {
			const error = new AudioTranscriptionError(
				"Transcription failed",
				context,
			);
			expect(error.code).toBe("whatsapp:audio_transcription_failed");
		});

		it("has system category", () => {
			const error = new AudioTranscriptionError(
				"Transcription failed",
				context,
			);
			expect(error.category).toBe("system");
		});

		it("has correct name", () => {
			const error = new AudioTranscriptionError(
				"Transcription failed",
				context,
			);
			expect(error.name).toBe("AudioTranscriptionError");
		});

		it("stores context", () => {
			const error = new AudioTranscriptionError(
				"Transcription failed",
				context,
			);
			expect(error.context).toEqual(context);
		});

		it("includes context in details", () => {
			const error = new AudioTranscriptionError(
				"Transcription failed",
				context,
			);
			expect(error.details).toEqual({
				messageId: context.messageId,
				url: context.attachmentUrl,
			});
		});

		it("preserves custom message", () => {
			const error = new AudioTranscriptionError(
				"Custom error message",
				context,
			);
			expect(error.message).toBe("Custom error message");
		});

		it("preserves cause", () => {
			const cause = new Error("API timeout");
			const error = new AudioTranscriptionError(
				"Transcription failed",
				context,
				cause,
			);
			expect(error.cause).toBe(cause);
		});
	});

	describe("WebhookClaimFailedError", () => {
		it("creates error with reason and message sid", () => {
			const error = new WebhookClaimFailedError({
				reason: "db_error",
				messageSid: "SM00000000000000000000000000000123",
			});

			expect(error.name).toBe("WebhookClaimFailedError");
			expect(error.code).toBe("whatsapp:webhook_claim_failed");
			expect(error.category).toBe("system");
			expect(error.message).toBe(
				"Failed to claim webhook for processing: db_error",
			);
			expect(error.details).toEqual({
				reason: "db_error",
				messageSid: "SM00000000000000000000000000000123",
			});
		});
	});

	describe("InboundUserNotFoundError", () => {
		it("creates error with phone details", () => {
			const error = new InboundUserNotFoundError({
				normalizedFrom: "+15555550123",
				rawFrom: "15555550123",
			});

			expect(error.name).toBe("InboundUserNotFoundError");
			expect(error.code).toBe("not_found:user");
			expect(error.category).toBe("not_found");
			expect(error.message).toBe(
				"User not found for phone: +15555550123 (normalized from 15555550123)",
			);
			expect(error.details).toEqual({
				normalizedFrom: "+15555550123",
				rawFrom: "15555550123",
			});
		});
	});
});
