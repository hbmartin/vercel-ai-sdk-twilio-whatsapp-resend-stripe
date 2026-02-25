import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Attachment } from "@/modules/chats";
import { asMessageId, asMessageSid } from "@/modules/kernel/domain";
import {
	type InboundMessage,
	toWhatsAppNumber,
} from "@/modules/whatsapp/domain";

const mocks = vi.hoisted(() => ({
	createTwilioMediaFetcher: vi.fn(),
	createOpenAiAudioTranscriber: vi.fn(),
	getAudioAttachments: vi.fn(),
	isSupportedAudioType: vi.fn(),
	getBoundReceiveTranscriptMessageAndRespond: vi.fn(),
	fetch: vi.fn(),
	logger: {
		debug: vi.fn(),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	},
}));

vi.mock(
	"@/modules/whatsapp/infrastructure/twilio/twilio-media-fetcher",
	() => ({
		createTwilioMediaFetcher: mocks.createTwilioMediaFetcher,
	}),
);

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: () => mocks.logger,
}));

vi.mock(
	"@/modules/whatsapp/infrastructure/ai/openai-audio-transcriber",
	() => ({
		createOpenAiAudioTranscriber: mocks.createOpenAiAudioTranscriber,
	}),
);

vi.mock("@/modules/whatsapp/domain", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@/modules/whatsapp/domain")>();
	return {
		...actual,
		getAudioAttachments: mocks.getAudioAttachments,
		isSupportedAudioType: mocks.isSupportedAudioType,
	};
});

vi.mock(
	"@/app/composition/workflows/migrate-media-urls/workflow-factory",
	() => ({
		getBoundReceiveTranscriptMessageAndRespond:
			mocks.getBoundReceiveTranscriptMessageAndRespond,
	}),
);

function buildInboundMessage(
	overrides: Partial<InboundMessage> = {},
): InboundMessage {
	return {
		messageSid: asMessageSid("SM00000000000000000000000000000123"),
		fromNumber: toWhatsAppNumber("+15559876543"),
		toNumber: toWhatsAppNumber("+15551234567"),
		numMedia: 0,
		attachments: [],
		...overrides,
	};
}

describe("transcribeAudioAttachmentsStep", () => {
	const messageId = asMessageId("msg-123");

	beforeEach(() => {
		vi.clearAllMocks();
		vi.stubGlobal("fetch", mocks.fetch);
	});

	it("returns no_audio when there are no audio attachments", async () => {
		mocks.getAudioAttachments.mockReturnValue([]);

		const { transcribeAudioAttachmentsStep } = await import(
			"@/app/composition/workflows/migrate-media-urls/media-migration-steps"
		);

		const result = await transcribeAudioAttachmentsStep({
			messageId,
			attachments: [],
		});

		expect(result).toEqual({ status: "no_audio" });
	});

	it("fetches audio from Twilio directly for non-migrated Twilio URLs", async () => {
		const audioAttachment: Attachment = {
			name: "audio.ogg",
			url: "https://api.twilio.com/2010-04-01/Accounts/AC123/Messages/MM123/Media/ME123",
			contentType: "audio/ogg",
		};
		const fetchMedia = vi.fn().mockResolvedValue({
			blob: new Blob(["audio bytes"], { type: "audio/ogg" }),
			contentType: "audio/ogg",
			filename: "audio.ogg",
		});
		const transcribe = vi.fn().mockResolvedValue({ text: "Transcript" });

		mocks.getAudioAttachments.mockReturnValue([audioAttachment]);
		mocks.isSupportedAudioType.mockReturnValue(true);
		mocks.createTwilioMediaFetcher.mockReturnValue({ fetchMedia });
		mocks.createOpenAiAudioTranscriber.mockReturnValue({ transcribe });

		const { transcribeAudioAttachmentsStep } = await import(
			"@/app/composition/workflows/migrate-media-urls/media-migration-steps"
		);

		const result = await transcribeAudioAttachmentsStep({
			messageId,
			attachments: [audioAttachment],
		});

		expect(result).toEqual({ status: "success", transcript: "Transcript" });
		expect(fetchMedia).toHaveBeenCalledWith({
			url: audioAttachment.url,
			contentType: "audio/ogg",
		});
		expect(mocks.fetch).not.toHaveBeenCalled();
	});

	it("uses direct fetch for migrated blob URLs", async () => {
		const audioAttachment: Attachment = {
			name: "audio.ogg",
			url: "https://x.public.blob.vercel-storage.com/audio.ogg",
			contentType: "audio/ogg",
		};
		const transcribe = vi.fn().mockResolvedValue({ text: "From blob" });

		mocks.getAudioAttachments.mockReturnValue([audioAttachment]);
		mocks.isSupportedAudioType.mockReturnValue(true);
		mocks.fetch.mockResolvedValue({
			ok: true,
			blob: vi
				.fn()
				.mockResolvedValue(new Blob(["audio"], { type: "audio/ogg" })),
		});
		mocks.createOpenAiAudioTranscriber.mockReturnValue({ transcribe });

		const { transcribeAudioAttachmentsStep } = await import(
			"@/app/composition/workflows/migrate-media-urls/media-migration-steps"
		);

		await transcribeAudioAttachmentsStep({
			messageId,
			attachments: [audioAttachment],
		});

		expect(mocks.fetch).toHaveBeenCalledWith(audioAttachment.url, {
			redirect: "error",
		});
		expect(mocks.createTwilioMediaFetcher).not.toHaveBeenCalled();
	});

	it("blocks non-Twilio non-migrated URLs from direct fetch", async () => {
		const audioAttachment: Attachment = {
			name: "audio.ogg",
			url: "https://example.com/uploads/audio.ogg",
			contentType: "audio/ogg",
		};

		mocks.getAudioAttachments.mockReturnValue([audioAttachment]);
		mocks.isSupportedAudioType.mockReturnValue(true);

		const { transcribeAudioAttachmentsStep } = await import(
			"@/app/composition/workflows/migrate-media-urls/media-migration-steps"
		);

		const result = await transcribeAudioAttachmentsStep({
			messageId,
			attachments: [audioAttachment],
		});

		expect(result).toEqual({
			status: "failed",
			error: "All transcriptions failed",
		});
		expect(mocks.fetch).not.toHaveBeenCalled();
		expect(mocks.createTwilioMediaFetcher).not.toHaveBeenCalled();
		expect(mocks.createOpenAiAudioTranscriber).not.toHaveBeenCalled();
		expect(mocks.logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "whatsapp.transcription.url_rejected",
			}),
		);
	});
});

describe("generateAiResponseForTranscriptStep", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("sends fallback message when transcription failed", async () => {
		const messenger = { sendMessageWithRetry: vi.fn() };
		mocks.getBoundReceiveTranscriptMessageAndRespond.mockReturnValue({
			receiveTranscriptMessageAndRespond: vi.fn(),
			messenger,
		});
		const inboundMessage = buildInboundMessage();

		const { generateAiResponseForTranscriptStep } = await import(
			"@/app/composition/workflows/migrate-media-urls/media-migration-steps"
		);

		const result = await generateAiResponseForTranscriptStep({
			inboundMessage,
			transcriptResult: {
				status: "failed",
				error: "All transcriptions failed",
			},
		});

		expect(result).toEqual({ status: "fallback_sent" });
		expect(messenger.sendMessageWithRetry).toHaveBeenCalledOnce();
	});

	it("uses transcript body when transcription succeeds", async () => {
		const receiveTranscriptMessageAndRespond = vi.fn();
		mocks.getBoundReceiveTranscriptMessageAndRespond.mockReturnValue({
			receiveTranscriptMessageAndRespond,
			messenger: { sendMessageWithRetry: vi.fn() },
		});
		const inboundMessage = buildInboundMessage();

		const { generateAiResponseForTranscriptStep } = await import(
			"@/app/composition/workflows/migrate-media-urls/media-migration-steps"
		);

		const result = await generateAiResponseForTranscriptStep({
			inboundMessage,
			transcriptResult: { status: "success", transcript: "hello" },
		});

		expect(result).toEqual({ status: "sent" });
		expect(inboundMessage.body).toBe("hello");
		expect(receiveTranscriptMessageAndRespond).toHaveBeenCalledWith(
			inboundMessage,
		);
	});
});
