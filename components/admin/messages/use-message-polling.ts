import { useEffect, useRef } from "react";
import { getAdminChatMessages } from "@/app/admin/actions/chat";
import { mergePolledMessages } from "@/components/admin/messages/admin-chat-optimistic";
import type { ChatId, ChatMessage } from "@/modules/chats";

const POLL_INTERVAL_MS = 5000;

interface UseMessagePollingParams {
	chatId: ChatId;
	isSending: boolean;
	messages: ChatMessage[];
	setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
	onNewMessages?: (messages: ChatMessage[]) => void;
}

export function useMessagePolling({
	chatId,
	isSending,
	messages: _messages,
	setMessages,
	onNewMessages,
}: UseMessagePollingParams): void {
	const isPollingRef = useRef(false);

	useEffect(() => {
		if (isSending) {
			return;
		}

		let isActive = true;

		const applyPolledMessages = (polledMessages: ChatMessage[]): void => {
			if (!isActive || polledMessages.length === 0) {
				return;
			}

			setMessages((prev) => {
				if (!isActive) {
					return prev;
				}

				const merged = mergePolledMessages({
					existing: prev,
					polled: polledMessages,
				});
				if (merged.hasNew) {
					onNewMessages?.(merged.messages);
				}
				return merged.messages;
			});
		};

		const poll = async () => {
			if (isPollingRef.current) {
				return;
			}
			isPollingRef.current = true;

			try {
				const result = await getAdminChatMessages(chatId);

				if (!result.success) {
					console.error("[AdminChat] Failed to poll messages", {
						chatId,
						error: result.error,
					});
					return;
				}

				applyPolledMessages(result.messages);
			} catch (error) {
				console.error("[AdminChat] Polling threw an error", {
					chatId,
					error,
				});
			} finally {
				isPollingRef.current = false;
			}
		};

		const intervalId = setInterval(poll, POLL_INTERVAL_MS);
		return () => {
			isActive = false;
			clearInterval(intervalId);
		};
	}, [chatId, isSending, onNewMessages, setMessages]);
}
