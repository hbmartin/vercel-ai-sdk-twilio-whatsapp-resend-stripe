import type { Attachment } from "@/modules/kernel/domain";

const SUPPORTED_AUDIO_TYPES = new Set([
	"audio/ogg",
	"audio/mpeg",
	"audio/mp3",
	"audio/wav",
	"audio/webm",
	"audio/mp4",
	"audio/m4a",
	"audio/aac",
	"audio/x-m4a",
]);

export function isSupportedAudioType(contentType: string): boolean {
	const normalized = (contentType.split(";")[0] ?? contentType)
		.trim()
		.toLowerCase();
	return SUPPORTED_AUDIO_TYPES.has(normalized);
}

export function isAudioAttachment(attachment: Attachment): boolean {
	return isSupportedAudioType(attachment.contentType);
}

export function getAudioAttachments(attachments: Attachment[]): Attachment[] {
	return attachments.filter(isAudioAttachment);
}

export function hasAudioAttachment(attachments: Attachment[]): boolean {
	return attachments.some(isAudioAttachment);
}
