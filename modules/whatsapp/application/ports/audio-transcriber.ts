import type { Attachment } from "@/modules/kernel/domain";

export interface TranscribeAudioParams {
	audioData: Uint8Array;
	contentType: Attachment["contentType"];
}

export interface TranscribeAudioResult {
	text: string;
}

export interface AudioTranscriber {
	transcribe: (params: TranscribeAudioParams) => Promise<TranscribeAudioResult>;
}
