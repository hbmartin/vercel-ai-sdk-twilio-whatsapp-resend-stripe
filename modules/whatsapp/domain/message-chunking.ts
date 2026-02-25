/**
 * Pure function for splitting messages by newlines to fit WhatsApp message limits.
 * No IO dependencies - this is domain-level text processing logic.
 */

function isBlankMessage(message: string): boolean {
	return message.trim().length === 0;
}

function canAppendLine(
	currentChunk: string,
	line: string,
	maxLength: number,
): boolean {
	const separatorLength = currentChunk ? 1 : 0;
	return currentChunk.length + line.length + separatorLength <= maxLength;
}

function appendLine(currentChunk: string, line: string): string {
	return currentChunk ? `${currentChunk}\n${line}` : line;
}

/**
 * Chunk a message by newlines to fit within a maximum character length.
 *
 * Uses a greedy line-packing algorithm that preserves paragraph structure:
 * - Splits on newline boundaries where possible
 * - If a single line exceeds maxLength, it's included as its own chunk
 *   (the downstream sender may truncate if needed)
 *
 * @param message - The message to chunk
 * @param maxLength - Maximum characters per chunk
 * @returns Array of message chunks, empty if input is empty/whitespace
 */
export function chunkMessageByNewlines(
	message: string,
	maxLength: number,
): string[] {
	if (!message || isBlankMessage(message)) {
		return [];
	}
	if (message.length <= maxLength) {
		return [message];
	}

	const lines = message.split("\n");
	const chunks: string[] = [];
	let currentChunk = "";

	for (const line of lines) {
		if (canAppendLine(currentChunk, line, maxLength)) {
			currentChunk = appendLine(currentChunk, line);
			continue;
		}

		if (currentChunk) {
			chunks.push(currentChunk);
		}
		// If a single line exceeds maxLength, include it as its own chunk
		currentChunk = line;
	}

	if (currentChunk) {
		chunks.push(currentChunk);
	}

	return chunks;
}
