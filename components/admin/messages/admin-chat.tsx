"use client";

import type { UseChatHelpers } from "@ai-sdk/react";
import { ArrowUp, Loader2 } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { sendAdminMessageForceWhatsApp } from "@/app/admin/actions/chat";
import {
	appendMessage,
	createOptimisticMessage,
	removeOptimisticMessage,
	replaceOptimisticMessage,
} from "@/components/admin/messages/admin-chat-optimistic";
import { useAdminMessageStream } from "@/components/admin/messages/use-admin-message-stream";
import { Messages } from "@/components/messages";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { ChatId, ChatMessage } from "@/modules/chats";

interface AdminChatProps {
	chatId: ChatId;
	initialMessages: ChatMessage[];
	/** Callback when new messages are received from polling */
	onNewMessages?: (messages: ChatMessage[]) => void;
}

type ChatStatus = UseChatHelpers<ChatMessage>["status"];

const getSendFailureDescription = (error: unknown): string =>
	error instanceof Error ? error.message : "Failed to send message";

export function AdminChat({
	chatId,
	initialMessages,
	onNewMessages,
}: AdminChatProps) {
	const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
	const [input, setInput] = useState("");
	const [isSending, setIsSending] = useState(false);
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	// Map isSending to a status compatible with Messages component
	const status: ChatStatus = isSending ? "submitted" : "ready";

	useAdminMessageStream({
		chatId,
		isSending,
		messages,
		setMessages,
		onNewMessages,
	});

	const sendMessage = useCallback(async () => {
		const trimmedInput = input.trim();
		if (!trimmedInput || isSending) {
			return;
		}

		// Create optimistic message (no createdAt - only server-confirmed messages have timestamps)
		const { optimisticId, message } = createOptimisticMessage({
			text: trimmedInput,
		});

		// Optimistically add message
		setMessages((prev) => appendMessage({ messages: prev, message }));
		setInput("");
		setIsSending(true);

		try {
			const result = await sendAdminMessageForceWhatsApp(chatId, trimmedInput);

			if (!result.success) {
				// Remove optimistic message on error
				setMessages((prev) =>
					removeOptimisticMessage({ messages: prev, optimisticId }),
				);
				toast({
					type: "error",
					description: result.error,
				});
				return;
			}

			// Replace optimistic message with server response
			setMessages((prev) =>
				replaceOptimisticMessage({
					messages: prev,
					optimisticId,
					confirmedMessage: result.message,
				}),
			);

			if (result.deliveryError) {
				toast({
					type: "error",
					description: `Message saved but failed to send: ${result.deliveryError}`,
				});
			}
		} catch (error) {
			// Remove optimistic message on error
			setMessages((prev) =>
				removeOptimisticMessage({ messages: prev, optimisticId }),
			);

			toast({
				type: "error",
				description: getSendFailureDescription(error),
			});
		} finally {
			setIsSending(false);
			textareaRef.current?.focus();
		}
	}, [chatId, input, isSending]);

	const onComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			sendMessage().catch((error) => {
				toast({
					type: "error",
					description: getSendFailureDescription(error),
				});
			});
		}
	};

	return (
		<div className="flex h-full flex-col bg-background">
			<Messages messages={messages} status={status} />

			<div className="sticky bottom-0 z-10 mx-auto flex w-full max-w-4xl gap-2 border-t bg-background px-2 pt-3 pb-3 md:px-4 md:pb-4">
				<div className="flex flex-1 items-end gap-2">
					<Textarea
						className={cn(
							"max-h-[200px] min-h-[44px] flex-1 resize-none rounded-xl border bg-background px-4 py-3 text-sm",
							"focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
						)}
						disabled={isSending}
						onChange={(e) => setInput(e.target.value)}
						onKeyDown={onComposerKeyDown}
						placeholder="Send a message via WhatsApp..."
						ref={textareaRef}
						rows={1}
						value={input}
					/>
					<Button
						aria-label={isSending ? "Sending message" : "Send message"}
						className="size-10 shrink-0 rounded-full"
						disabled={!input.trim() || isSending}
						onClick={sendMessage}
						size="icon"
						type="button"
					>
						{isSending ? (
							<Loader2 className="size-4 animate-spin" />
						) : (
							<ArrowUp className="size-4" />
						)}
					</Button>
				</div>
			</div>
		</div>
	);
}
