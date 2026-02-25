import { openai } from "@ai-sdk/openai";
import { experimental_transcribe as transcribe } from "ai";
import { createLogger } from "@/modules/kernel/observability";
import type { AudioTranscriber } from "../../application/ports/audio-transcriber";

const TRANSCRIPTION_MODEL = "gpt-4o-transcribe";
const TRANSCRIPTION_TIMEOUT_MS = 120_000;

export function createOpenAiAudioTranscriber(): AudioTranscriber {
	const logger = createLogger("whatsapp.audio-transcriber");

	return {
		async transcribe(params) {
			const { audioData, contentType } = params;

			logger.info({
				event: "whatsapp.transcription.started",
				details: { contentType, audioSize: audioData.length },
			});

			const result = await transcribe({
				model: openai.transcription(TRANSCRIPTION_MODEL),
				audio: audioData,
				abortSignal: AbortSignal.timeout(TRANSCRIPTION_TIMEOUT_MS),
			});

			logger.info({
				event: "whatsapp.transcription.completed",
				details: {
					textLength: result.text.length,
					durationMs: result.durationInSeconds
						? result.durationInSeconds * 1000
						: undefined,
				},
			});

			return { text: result.text };
		},
	};
}
