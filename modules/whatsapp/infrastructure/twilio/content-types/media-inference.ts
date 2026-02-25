/** Regex pattern for extracting file extension from URL pathname */
const FILE_EXTENSION_REGEX = /\.[a-z0-9]+$/;

/** Video file extensions */
const VIDEO_EXTENSIONS = new Set([
	".mp4",
	".mov",
	".avi",
	".webm",
	".mkv",
	".3gp",
]);

/** Document file extensions */
const DOCUMENT_EXTENSIONS = new Set([
	".pdf",
	".doc",
	".docx",
	".ppt",
	".pptx",
	".xls",
	".xlsx",
	".txt",
	".csv",
]);

/**
 * Infers the media type from a URL by checking the file extension.
 * Falls back to "image" for unrecognized extensions.
 *
 * Note: Audio files (mp3, wav, ogg, m4a, etc.) are not currently supported
 * by our Twilio content type templates and will default to "image", which
 * may cause unexpected behavior. If audio support is needed, add an
 * AUDIO_EXTENSIONS set and expand the return type.
 */
export function inferMediaTypeFromUrl(
	url: string,
): "image" | "video" | "document" {
	try {
		const pathname = new URL(url).pathname.toLowerCase();
		const extMatch = pathname.match(FILE_EXTENSION_REGEX);
		if (!extMatch) {
			return "image";
		}
		const ext = extMatch[0];
		if (VIDEO_EXTENSIONS.has(ext)) {
			return "video";
		}
		if (DOCUMENT_EXTENSIONS.has(ext)) {
			return "document";
		}
		return "image";
	} catch {
		return "image";
	}
}
