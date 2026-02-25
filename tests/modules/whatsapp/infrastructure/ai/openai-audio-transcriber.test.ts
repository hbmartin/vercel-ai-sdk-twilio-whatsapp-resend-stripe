import { beforeEach, describe, expect, it, vi } from "vitest";

const mockLogger = {
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
};

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: () => mockLogger,
}));

const mockTranscribe = vi.fn();

vi.mock("ai", () => ({
	experimental_transcribe: mockTranscribe,
}));

vi.mock("@ai-sdk/openai", () => ({
	openai: {
		transcription: vi.fn().mockReturnValue({ modelId: "gpt-4o-transcribe" }),
	},
}));

describe("createOpenAiAudioTranscriber", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("transcribes audio successfully", async () => {
		const expectedText = "Hello, this is a test transcription.";
		mockTranscribe.mockResolvedValue({
			text: expectedText,
			durationInSeconds: 5.5,
		});

		const { createOpenAiAudioTranscriber } = await import(
			"@/modules/whatsapp/infrastructure/ai/openai-audio-transcriber"
		);

		const transcriber = createOpenAiAudioTranscriber();
		const audioData = new Uint8Array([1, 2, 3, 4]);

		const result = await transcriber.transcribe({
			audioData,
			contentType: "audio/ogg",
		});

		expect(result.text).toBe(expectedText);
		expect(mockTranscribe).toHaveBeenCalledWith(
			expect.objectContaining({
				audio: audioData,
				model: expect.objectContaining({ modelId: "gpt-4o-transcribe" }),
			}),
		);
	});

	it("logs transcription start and completion", async () => {
		mockTranscribe.mockResolvedValue({
			text: "Test",
			durationInSeconds: 2.0,
		});

		const { createOpenAiAudioTranscriber } = await import(
			"@/modules/whatsapp/infrastructure/ai/openai-audio-transcriber"
		);

		const transcriber = createOpenAiAudioTranscriber();
		const audioData = new Uint8Array([1, 2, 3]);

		await transcriber.transcribe({
			audioData,
			contentType: "audio/mpeg",
		});

		expect(mockLogger.info).toHaveBeenCalledWith({
			event: "whatsapp.transcription.started",
			details: { contentType: "audio/mpeg", audioSize: 3 },
		});

		expect(mockLogger.info).toHaveBeenCalledWith({
			event: "whatsapp.transcription.completed",
			details: {
				textLength: 4,
				durationMs: 2000,
			},
		});
	});

	it("handles missing duration in result", async () => {
		mockTranscribe.mockResolvedValue({
			text: "Test",
		});

		const { createOpenAiAudioTranscriber } = await import(
			"@/modules/whatsapp/infrastructure/ai/openai-audio-transcriber"
		);

		const transcriber = createOpenAiAudioTranscriber();

		await transcriber.transcribe({
			audioData: new Uint8Array([1]),
			contentType: "audio/wav",
		});

		expect(mockLogger.info).toHaveBeenCalledWith({
			event: "whatsapp.transcription.completed",
			details: {
				textLength: 4,
				durationMs: undefined,
			},
		});
	});

	it("propagates errors from transcribe", async () => {
		const error = new Error("Transcription API error");
		mockTranscribe.mockRejectedValue(error);

		const { createOpenAiAudioTranscriber } = await import(
			"@/modules/whatsapp/infrastructure/ai/openai-audio-transcriber"
		);

		const transcriber = createOpenAiAudioTranscriber();

		await expect(
			transcriber.transcribe({
				audioData: new Uint8Array([1]),
				contentType: "audio/ogg",
			}),
		).rejects.toThrow("Transcription API error");
	});
});
