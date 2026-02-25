import type { Attachment, ChatId } from "@/modules/chats";
import { getErrorMessage, type MessageId } from "@/modules/kernel/domain";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { TwilioMediaFetcher } from "@/modules/whatsapp/application/ports/twilio-media-fetcher";
import type { WhatsAppMessenger } from "@/modules/whatsapp/application/ports/whatsapp-messenger";
import {
	AudioTranscriptionError,
	getAudioAttachments,
	type InboundMessage,
	isAlreadyMigrated,
	isSupportedAudioType,
} from "@/modules/whatsapp/domain";
import { createOpenAiAudioTranscriber } from "@/modules/whatsapp/infrastructure/ai/openai-audio-transcriber";
import { createTwilioMediaFetcher } from "@/modules/whatsapp/infrastructure/twilio/twilio-media-fetcher";
import { getBoundReceiveTranscriptMessageAndRespond } from "./workflow-factory";

export { hasAudioAttachment } from "@/modules/whatsapp/domain";

export interface TranscribeAudioAttachmentsStepParams {
	messageId: MessageId;
	attachments: Attachment[];
}

export type TranscribeAudioAttachmentsStepResult =
	| { status: "success"; transcript: string }
	| { status: "partial"; transcript: string; failedCount: number }
	| { status: "failed"; error: string }
	| { status: "no_audio" };

const TWILIO_MEDIA_HOST = "api.twilio.com";

interface TranscriptionContext {
	logger: Logger;
	messageId: MessageId;
	twilioMediaFetcher?: TwilioMediaFetcher;
}

type SingleTranscriptionResult =
	| { status: "success"; transcript: string }
	| { status: "failed"; error: string };

interface AudioContent {
	audioData: Uint8Array;
	contentType: string;
}

function isTwilioMediaUrl(url: string): boolean {
	try {
		const parsed = new URL(url);
		return (
			parsed.protocol === "https:" &&
			parsed.hostname.toLowerCase() === TWILIO_MEDIA_HOST
		);
	} catch {
		return false;
	}
}

function isSafeMigratedBlobUrl(url: string): boolean {
	if (!isAlreadyMigrated(url)) {
		return false;
	}
	try {
		const parsed = new URL(url);
		return parsed.protocol === "https:";
	} catch {
		return false;
	}
}

function getTwilioMediaFetcher(ctx: TranscriptionContext): TwilioMediaFetcher {
	if (ctx.twilioMediaFetcher !== undefined) {
		return ctx.twilioMediaFetcher;
	}
	ctx.twilioMediaFetcher = createTwilioMediaFetcher();
	return ctx.twilioMediaFetcher;
}

async function blobToAudioContent(params: {
	blob: Blob;
	contentType: string;
}): Promise<AudioContent> {
	let arrayBuffer: ArrayBuffer;
	try {
		arrayBuffer = await params.blob.arrayBuffer();
	} catch {
		arrayBuffer = await new Response(params.blob).arrayBuffer();
	}
	return {
		audioData: new Uint8Array(arrayBuffer),
		contentType: params.contentType,
	};
}

async function fetchAudioFromTwilio(
	attachment: Attachment,
	ctx: TranscriptionContext,
): Promise<AudioContent | SingleTranscriptionResult> {
	try {
		const mediaFetcher = getTwilioMediaFetcher(ctx);
		const media = await mediaFetcher.fetchMedia({
			url: attachment.url,
			contentType: attachment.contentType,
		});

		return await blobToAudioContent({
			blob: media.blob,
			contentType: media.contentType,
		});
	} catch (error) {
		ctx.logger.warn({
			event: "whatsapp.transcription.fetch_failed",
			details: {
				messageId: ctx.messageId,
				url: attachment.url,
				error: getErrorMessage(error),
			},
		});
		return { status: "failed", error: "Fetch failed" };
	}
}

async function fetchAudioFromUrl(
	attachment: Attachment,
	ctx: TranscriptionContext,
): Promise<AudioContent | SingleTranscriptionResult> {
	const response = await fetch(attachment.url, { redirect: "error" });
	if (!response.ok) {
		ctx.logger.warn({
			event: "whatsapp.transcription.fetch_failed",
			details: {
				messageId: ctx.messageId,
				url: attachment.url,
				status: response.status,
			},
		});
		return { status: "failed", error: "Fetch failed" };
	}

	return await blobToAudioContent({
		blob: await response.blob(),
		contentType: attachment.contentType,
	});
}

async function fetchAudioContent(
	attachment: Attachment,
	ctx: TranscriptionContext,
): Promise<AudioContent | SingleTranscriptionResult> {
	if (isTwilioMediaUrl(attachment.url) && !isAlreadyMigrated(attachment.url)) {
		return await fetchAudioFromTwilio(attachment, ctx);
	}

	if (!isSafeMigratedBlobUrl(attachment.url)) {
		ctx.logger.warn({
			event: "whatsapp.transcription.url_rejected",
			details: {
				messageId: ctx.messageId,
				url: attachment.url,
			},
		});
		return { status: "failed", error: "Fetch failed" };
	}

	return await fetchAudioFromUrl(attachment, ctx);
}

async function transcribeSingleAttachment(
	attachment: Attachment,
	ctx: TranscriptionContext,
): Promise<SingleTranscriptionResult> {
	const { logger, messageId } = ctx;

	if (!isSupportedAudioType(attachment.contentType)) {
		logger.warn({
			event: "whatsapp.transcription.unsupported_type",
			details: { messageId, contentType: attachment.contentType },
		});
		return { status: "failed", error: "Unsupported audio type" };
	}

	const audioContent = await fetchAudioContent(attachment, ctx);
	if ("status" in audioContent) {
		return audioContent;
	}

	const transcriber = createOpenAiAudioTranscriber();
	const result = await transcriber.transcribe({
		audioData: audioContent.audioData,
		contentType: audioContent.contentType,
	});

	if (result.text.trim().length === 0) {
		logger.warn({
			event: "whatsapp.transcription.empty_result",
			details: { messageId, url: attachment.url },
		});
		return { status: "failed", error: "Empty result" };
	}

	return { status: "success", transcript: result.text.trim() };
}

async function tryTranscribeAttachment(
	attachment: Attachment,
	ctx: TranscriptionContext,
): Promise<SingleTranscriptionResult> {
	try {
		return await transcribeSingleAttachment(attachment, ctx);
	} catch (error) {
		const transcriptionError = new AudioTranscriptionError(
			`Failed to transcribe audio: ${getErrorMessage(error)}`,
			{ messageId: ctx.messageId, attachmentUrl: attachment.url },
			error,
		);
		ctx.logger.warn({
			event: "whatsapp.transcription.failed",
			error: transcriptionError.message,
			details: { messageId: ctx.messageId, url: attachment.url },
		});
		return { status: "failed", error: transcriptionError.message };
	}
}

export async function transcribeAudioAttachmentsStep(
	params: TranscribeAudioAttachmentsStepParams,
): Promise<TranscribeAudioAttachmentsStepResult> {
	"use step";

	const logger = createLogger("whatsapp.workflow.audio-transcription");
	const { messageId, attachments } = params;

	const audioAttachments = getAudioAttachments(attachments);
	if (audioAttachments.length === 0) {
		logger.info({
			event: "whatsapp.transcription.no_audio_attachments",
			details: { messageId },
		});
		return { status: "no_audio" };
	}

	logger.info({
		event: "whatsapp.transcription.started",
		details: { messageId, audioCount: audioAttachments.length },
	});

	const ctx: TranscriptionContext = { logger, messageId };
	const results = await Promise.all(
		audioAttachments.map((att) => tryTranscribeAttachment(att, ctx)),
	);

	const transcripts = results
		.filter((r) => r.status === "success")
		.map((r) => r.transcript);
	const failedCount = results.filter((r) => r.status === "failed").length;

	if (transcripts.length === 0) {
		logger.warn({
			event: "whatsapp.transcription.all_failed",
			details: { messageId, failedCount },
		});
		return { status: "failed", error: "All transcriptions failed" };
	}

	const combinedTranscript = transcripts.join("\n");

	if (failedCount > 0) {
		return { status: "partial", transcript: combinedTranscript, failedCount };
	}

	logger.info({
		event: "whatsapp.transcription.completed",
		details: { messageId, transcriptLength: combinedTranscript.length },
	});

	return { status: "success", transcript: combinedTranscript };
}

export interface GenerateAiResponseForTranscriptStepParams {
	inboundMessage: InboundMessage;
	transcriptResult: TranscribeAudioAttachmentsStepResult;
}

export interface GenerateAiResponseForTranscriptStepResult {
	status: "sent" | "fallback_sent" | "skipped";
	chatId?: ChatId | undefined;
}

const AUDIO_FALLBACK_MESSAGE =
	"I received your audio but couldn't process it. Could you try again or send a text message?";

async function sendFallbackMessage(
	inboundMessage: InboundMessage,
	messenger: WhatsAppMessenger,
): Promise<GenerateAiResponseForTranscriptStepResult> {
	await messenger.sendMessageWithRetry({
		to: inboundMessage.fromNumber,
		response: AUDIO_FALLBACK_MESSAGE,
	});

	return { status: "fallback_sent" };
}

export async function generateAiResponseForTranscriptStep(
	params: GenerateAiResponseForTranscriptStepParams,
): Promise<GenerateAiResponseForTranscriptStepResult> {
	"use step";

	const logger = createLogger("whatsapp.workflow.audio-transcription");
	const { inboundMessage, transcriptResult } = params;
	if (
		inboundMessage.body !== undefined &&
		inboundMessage.body.trim().length > 0
	) {
		logger.warn({
			event: "whatsapp.transcription.unexpected_body",
			details: { messageId: inboundMessage.dbMessageId },
		});
		return { status: "skipped" };
	}
	if (transcriptResult.status === "no_audio") {
		return { status: "skipped" };
	}
	const dependencies = getBoundReceiveTranscriptMessageAndRespond();
	if (transcriptResult.status === "failed") {
		logger.info({
			event: "whatsapp.transcription.sending_audio_fallback",
			details: { messageId: inboundMessage.dbMessageId },
		});
		return sendFallbackMessage(inboundMessage, dependencies.messenger);
	}
	inboundMessage.body = transcriptResult.transcript;
	await dependencies.receiveTranscriptMessageAndRespond(inboundMessage);
	return { status: "sent" };
}
