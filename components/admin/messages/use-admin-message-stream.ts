import { useEffect, useRef } from "react";
import { mergePolledMessages } from "@/components/admin/messages/admin-chat-optimistic";
import type { ChatId, ChatMessage } from "@/modules/chats";

interface StreamPayload {
	type: string;
	data?: {
		messages?: ChatMessage[];
	};
}

interface UseAdminMessageStreamParams {
	chatId: ChatId;
	isSending: boolean;
	messages: ChatMessage[];
	setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
	onNewMessages?: (messages: ChatMessage[]) => void;
}

const STREAM_PATH_PREFIX = "/api/admin/messages";

function isAdminMessagesPayload(payload: StreamPayload): payload is {
	type: "data-admin-messages";
	data: { messages: ChatMessage[] };
} {
	return (
		payload.type === "data-admin-messages" &&
		Array.isArray(payload.data?.messages)
	);
}

export function useAdminMessageStream({
	chatId,
	isSending,
	messages,
	setMessages,
	onNewMessages,
}: UseAdminMessageStreamParams): void {
	const onNewMessagesRef = useRef(onNewMessages);
	const pendingStreamMessagesRef = useRef<ChatMessage[] | undefined>(undefined);

	onNewMessagesRef.current = onNewMessages;

	useEffect(() => {
		const pendingStreamMessages = pendingStreamMessagesRef.current;
		if (
			pendingStreamMessages === undefined ||
			pendingStreamMessages !== messages
		) {
			return;
		}

		pendingStreamMessagesRef.current = undefined;
		onNewMessagesRef.current?.(messages);
	}, [messages]);

	useEffect(() => {
		if (isSending || typeof window === "undefined" || !window.EventSource) {
			return;
		}

		const streamUrl = `${STREAM_PATH_PREFIX}/${chatId}/stream`;
		const eventSource = new EventSource(streamUrl);

		eventSource.onmessage = (event: MessageEvent<string>) => {
			try {
				const payload = JSON.parse(event.data) as StreamPayload;
				if (!isAdminMessagesPayload(payload)) {
					return;
				}

				setMessages((previousMessages) => {
					const mergedFromPrevious = mergePolledMessages({
						existing: previousMessages,
						polled: payload.data.messages,
					});

					if (!mergedFromPrevious.hasNew) {
						return previousMessages;
					}

					pendingStreamMessagesRef.current = mergedFromPrevious.messages;
					return mergedFromPrevious.messages;
				});
			} catch (error) {
				console.error("[AdminChat] Failed to parse message stream event", {
					chatId,
					error,
				});
			}
		};

		eventSource.onerror = (error) => {
			console.error("[AdminChat] Message stream error", {
				chatId,
				error,
			});
		};

		return () => {
			eventSource.close();
		};
	}, [chatId, isSending, setMessages]);
}
