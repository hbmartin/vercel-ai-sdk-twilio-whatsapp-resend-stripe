import { generateUUID } from "@/lib/ids/uuid";
import type { ChatMessage } from "@/modules/chats/domain";

export interface CreateOptimisticMessageParams {
	text: string;
}

export interface OptimisticMessageResult {
	optimisticId: string;
	message: ChatMessage;
}

export interface AppendMessageParams {
	messages: ChatMessage[];
	message: ChatMessage;
}

export interface ReplaceOptimisticMessageParams {
	messages: ChatMessage[];
	optimisticId: string;
	confirmedMessage: ChatMessage;
}

export interface RemoveOptimisticMessageParams {
	messages: ChatMessage[];
	optimisticId: string;
}

export function createOptimisticMessage({
	text,
}: CreateOptimisticMessageParams): OptimisticMessageResult {
	const optimisticId = generateUUID();
	const message: ChatMessage = {
		id: optimisticId,
		role: "assistant",
		parts: [{ type: "text", text }],
	};

	return { optimisticId, message };
}

export function appendMessage({
	messages,
	message,
}: AppendMessageParams): ChatMessage[] {
	return [...messages, message];
}

export function replaceOptimisticMessage({
	messages,
	optimisticId,
	confirmedMessage,
}: ReplaceOptimisticMessageParams): ChatMessage[] {
	const index = messages.findIndex((message) => message.id === optimisticId);

	if (index === -1) {
		return messages;
	}

	return [
		...messages.slice(0, index),
		confirmedMessage,
		...messages.slice(index + 1),
	];
}

export function removeOptimisticMessage({
	messages,
	optimisticId,
}: RemoveOptimisticMessageParams): ChatMessage[] {
	const nextMessages = messages.filter(
		(message) => message.id !== optimisticId,
	);
	return nextMessages.length === messages.length ? messages : nextMessages;
}

export interface MergePolledMessagesParams {
	existing: ChatMessage[];
	polled: ChatMessage[];
}

export interface MergePolledMessagesResult {
	messages: ChatMessage[];
	hasNew: boolean;
}

/**
 * Deduplicates polled messages against existing ones and merges any new messages.
 * Returns the original array reference when nothing changed.
 */
export function mergePolledMessages({
	existing,
	polled,
}: MergePolledMessagesParams): MergePolledMessagesResult {
	if (polled.length === 0) {
		return { messages: existing, hasNew: false };
	}

	const mergedMessages = [...existing];
	const existingById = new Map(
		existing.map((message, index) => [message.id, { message, index }] as const),
	);
	let hasChanges = false;

	for (const polledMessage of polled) {
		const existingEntry = existingById.get(polledMessage.id);
		if (!existingEntry) {
			mergedMessages.push(polledMessage);
			hasChanges = true;
			continue;
		}

		const existingSnapshot = JSON.stringify(existingEntry.message);
		const polledSnapshot = JSON.stringify(polledMessage);
		if (existingSnapshot !== polledSnapshot) {
			mergedMessages[existingEntry.index] = polledMessage;
			hasChanges = true;
		}
	}

	if (!hasChanges) {
		return { messages: existing, hasNew: false };
	}

	return {
		messages: mergedMessages,
		hasNew: true,
	};
}
