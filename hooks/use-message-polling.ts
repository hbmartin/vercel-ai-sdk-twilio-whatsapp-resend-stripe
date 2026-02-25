"use client";

import type { UseChatHelpers } from "@ai-sdk/react";
import { useEffect, useRef, useState } from "react";
import { getChatMessages } from "@/app/admin/actions/chat";
import type { ChatId } from "@/modules/chats";
import type { ChatMessage } from "@/modules/chats/domain/message-types";
import { createClientLogger } from "@/modules/kernel/observability/client-logger";

const logger = createClientLogger("message-polling");

const POLL_INTERVAL_MS = 5000;

function isNonRetryableAuthCode(code: string | undefined): boolean {
	if (!code) {
		return false;
	}
	if (code === "unauthorized" || code === "forbidden") {
		return true;
	}
	return code.startsWith("unauthorized:") || code.startsWith("forbidden:");
}

function isNonRetryableAuthError(error: unknown): boolean {
	if (!(error instanceof Error)) {
		return false;
	}

	const code =
		"code" in error && typeof error.code === "string" ? error.code : undefined;
	const status =
		"status" in error && typeof error.status === "number"
			? error.status
			: undefined;
	if (isNonRetryableAuthCode(code)) {
		return true;
	}

	if (status === 401 || status === 403) {
		return true;
	}

	const authPatterns = [
		"you need to sign in",
		"this chat belongs to another user",
	];
	const lowerMessage = error.message?.toLowerCase() ?? "";
	return authPatterns.some((pattern) => lowerMessage.includes(pattern));
}

interface UseMessagePollingParams {
	chatId: ChatId;
	messages: ChatMessage[];
	setMessages: UseChatHelpers<ChatMessage>["setMessages"];
	status: UseChatHelpers<ChatMessage>["status"];
	enabled?: boolean | undefined;
	onNewMessages?: ((messages: ChatMessage[]) => void) | undefined;
}

interface UseMessagePollingResult {
	permanentError: Error | null;
}

function shouldPoll(
	enabled: boolean,
	status: UseMessagePollingParams["status"],
): boolean {
	return enabled && status !== "streaming" && status !== "submitted";
}

function hasNewMessages(
	fetchedMessages: ChatMessage[],
	lastMessageId: string | undefined,
): boolean {
	const lastFetchedId = fetchedMessages.at(-1)?.id;
	return Boolean(lastFetchedId && lastFetchedId !== lastMessageId);
}

export function useMessagePolling({
	chatId,
	messages,
	setMessages,
	status,
	enabled = true,
	onNewMessages,
}: UseMessagePollingParams): UseMessagePollingResult {
	const lastMessageIdRef = useRef<string | undefined>(messages.at(-1)?.id);
	const [permanentError, setPermanentError] = useState<Error | null>(null);

	useEffect(() => {
		lastMessageIdRef.current = messages.at(-1)?.id;
	}, [messages]);

	useEffect(() => {
		if (!shouldPoll(enabled, status)) {
			return;
		}

		let isCancelled = false;
		let intervalId: ReturnType<typeof setInterval> | undefined;

		const stopPollingForAuthError = (errorInstance: Error) => {
			clearInterval(intervalId);
			isCancelled = true;
			setPermanentError(errorInstance);
			logger.warn({
				event: "poll.stopped.auth_error",
				chatId,
				error: errorInstance.message,
				details: { reason: "non_retryable_auth_failure" },
			});
		};

		const handlePollError = (error: unknown) => {
			const errorInstance =
				error instanceof Error ? error : new Error(String(error));

			if (isNonRetryableAuthError(errorInstance)) {
				stopPollingForAuthError(errorInstance);
				return;
			}

			logger.warn({
				event: "poll.failed",
				chatId,
				error: errorInstance.message,
			});
			return;
		};

		const handleResultFailure = (errorMessage: string, code?: string) => {
			const errorInstance = new Error(errorMessage);
			if (isNonRetryableAuthCode(code)) {
				stopPollingForAuthError(errorInstance);
				return;
			}

			logger.warn({
				event: "poll.failed",
				chatId,
				error: errorInstance.message,
			});
		};

		const resolveChatMessages = async () => {
			const result = await getChatMessages({ chatId }).catch(handlePollError);

			if (!result) {
				return null;
			}

			if (!result.success) {
				handleResultFailure(result.error, result.code);
				return null;
			}

			return result.messages;
		};

		const applyNewMessages = (fetchedMessages: ChatMessage[]) => {
			if (!hasNewMessages(fetchedMessages, lastMessageIdRef.current)) {
				return;
			}

			setMessages(fetchedMessages);
			onNewMessages?.(fetchedMessages);
		};

		const poll = async () => {
			if (isCancelled) {
				return;
			}

			const fetchedMessages = await resolveChatMessages();

			if (isCancelled || !fetchedMessages) {
				return;
			}

			applyNewMessages(fetchedMessages);
		};

		intervalId = setInterval(poll, POLL_INTERVAL_MS);
		return () => {
			isCancelled = true;
			clearInterval(intervalId);
		};
	}, [chatId, setMessages, status, enabled, onNewMessages]);

	return { permanentError };
}
