import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Attachment } from "@/modules/chats";
import { asMessageId, asMessageSid } from "@/modules/kernel/domain";
import {
	type InboundMessage,
	type MigrateMediaUrlsParams,
	toWhatsAppNumber,
} from "@/modules/whatsapp/domain";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
	start: vi.fn(),
	transcribeAudioAttachmentsStep: vi.fn(),
	generateAiResponseForTranscriptStep: vi.fn(),
	hasAudioAttachment: vi.fn(),
}));

vi.mock("workflow/api", () => ({
	start: mocks.start,
}));

vi.mock(
	"@/app/composition/workflows/migrate-media-urls/media-migration-steps",
	() => ({
		transcribeAudioAttachmentsStep: mocks.transcribeAudioAttachmentsStep,
		generateAiResponseForTranscriptStep:
			mocks.generateAiResponseForTranscriptStep,
	}),
);

vi.mock("@/modules/whatsapp/domain", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@/modules/whatsapp/domain")>();
	return {
		...actual,
		hasAudioAttachment: mocks.hasAudioAttachment,
	};
});

type WorkflowFn = (params: MigrateMediaUrlsParams) => Promise<void>;

function buildInboundMessage(
	attachments: Attachment[],
	overrides: Partial<InboundMessage> = {},
): InboundMessage {
	return {
		messageSid: asMessageSid("SM00000000000000000000000000000123"),
		fromNumber: toWhatsAppNumber("+15559876543"),
		toNumber: toWhatsAppNumber("+15551234567"),
		numMedia: attachments.length,
		attachments,
		...overrides,
	};
}

describe("media-migration composition", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
		mocks.hasAudioAttachment.mockReturnValue(false);
		mocks.transcribeAudioAttachmentsStep.mockResolvedValue({
			status: "no_audio",
		});
		mocks.generateAiResponseForTranscriptStep.mockResolvedValue({
			status: "skipped",
		});
		mocks.start.mockImplementation(
			async (workflowFn: WorkflowFn, args: Parameters<WorkflowFn>) => {
				await workflowFn(args[0]);
			},
		);
	});

	it("calls workflow start with correct params", async () => {
		const { createMediaMigrationTrigger } = await import(
			"@/app/composition/workflows/migrate-media-urls/media-migration"
		);
		const trigger = createMediaMigrationTrigger();
		const params: MigrateMediaUrlsParams = {
			messageId: asMessageId("msg-123"),
			inboundMessage: buildInboundMessage([]),
		};

		await trigger(params);

		expect(mocks.start).toHaveBeenCalledWith(expect.any(Function), [params]);
	});

	it("does not transcribe when there is no audio attachment", async () => {
		const { createMediaMigrationTrigger } = await import(
			"@/app/composition/workflows/migrate-media-urls/media-migration"
		);
		const trigger = createMediaMigrationTrigger();
		const imageAttachment = {
			name: "image.jpg",
			url: "https://example.com/image.jpg",
			contentType: "image/jpeg",
		};

		await trigger({
			messageId: asMessageId("msg-123"),
			inboundMessage: buildInboundMessage([imageAttachment]),
		});

		expect(mocks.transcribeAudioAttachmentsStep).not.toHaveBeenCalled();
		expect(mocks.generateAiResponseForTranscriptStep).not.toHaveBeenCalled();
	});

	it("transcribes and generates AI response for audio attachments", async () => {
		mocks.hasAudioAttachment.mockReturnValue(true);
		const transcriptResult = {
			status: "success" as const,
			transcript: "hello",
		};
		mocks.transcribeAudioAttachmentsStep.mockResolvedValue(transcriptResult);

		const { createMediaMigrationTrigger } = await import(
			"@/app/composition/workflows/migrate-media-urls/media-migration"
		);
		const trigger = createMediaMigrationTrigger();
		const audioAttachment = {
			name: "audio.ogg",
			url: "https://api.twilio.com/media/ME1",
			contentType: "audio/ogg",
		};
		const inboundMessage = buildInboundMessage([audioAttachment]);

		await trigger({
			messageId: asMessageId("msg-123"),
			inboundMessage,
		});

		expect(mocks.transcribeAudioAttachmentsStep).toHaveBeenCalledWith({
			messageId: asMessageId("msg-123"),
			attachments: [audioAttachment],
		});
		expect(mocks.generateAiResponseForTranscriptStep).toHaveBeenCalledWith({
			inboundMessage,
			transcriptResult,
		});
	});
});
