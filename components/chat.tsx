"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useRouter, useSearchParams } from "next/navigation";
import type { Dispatch, SetStateAction } from "react";
import { useEffect, useRef, useState } from "react";
import { fetchWithErrorHandlers } from "@/components/shared/browser";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAutoResume } from "@/hooks/use-auto-resume";
import { useMessagePolling } from "@/hooks/use-message-polling";
import { generateUUID } from "@/lib/ids/uuid";
import type { AppUsage } from "@/modules/ai/domain";
import type { Attachment, ChatMessage } from "@/modules/chats/domain";
import { isProductionEnvironment } from "@/modules/kernel/config/environment";
import { type ChatId, ChatSDKError } from "@/modules/kernel/domain";
import { Messages } from "./messages";
import { MultimodalInput } from "./multimodal-input";
import { toast } from "./toast";

export function Chat({
	id,
	initialMessages,
	isReadonly,
	autoResume,
	onNewMessages,
}: {
	id: ChatId;
	initialMessages: ChatMessage[];
	isReadonly: boolean;
	autoResume: boolean;
	initialLastContext?: AppUsage;
	/** Callback when new messages are received from polling */
	onNewMessages?: (messages: ChatMessage[]) => void;
}) {
	const router = useRouter();

	// Handle browser back/forward navigation
	useEffect(() => {
		const handlePopState = () => {
			// When user navigates back/forward, refresh to sync with URL
			router.refresh();
		};

		window.addEventListener("popstate", handlePopState);
		return () => window.removeEventListener("popstate", handlePopState);
	}, [router]);

	const [input, setInput] = useState<string>("");
	const [showCreditCardAlert, setShowCreditCardAlert] = useState(false);
	const setMessagesRef = useRef<Dispatch<SetStateAction<ChatMessage[]>>>(null);

	const { messages, setMessages, sendMessage, status, stop, resumeStream } =
		useChat<ChatMessage>({
			id,
			messages: initialMessages,
			experimental_throttle: 100,
			generateId: generateUUID,
			transport: new DefaultChatTransport({
				api: "/api/chat",
				fetch: fetchWithErrorHandlers,
				prepareSendMessagesRequest(request) {
					return {
						body: {
							id: request.id,
							message: request.messages.at(-1),
							...request.body,
						},
					};
				},
			}),
			onData: (dataPart) => {
				if (dataPart.type === "data-appendMessage" && setMessagesRef.current) {
					try {
						const message = JSON.parse(dataPart.data);
						setMessagesRef.current((msgs) => [...msgs, message]);
					} catch (error) {
						console.error("Failed to parse appendMessage data:", error);
					}
				}
			},
			// onFinish: () => {
			//   mutate(unstable_serialize(getChatHistoryPaginationKey));
			// },
			onError: (error) => {
				if (error instanceof ChatSDKError) {
					// Check if it's a credit card error
					if (
						error.message?.includes("AI Gateway requires a valid credit card")
					) {
						setShowCreditCardAlert(true);
					} else {
						toast({
							type: "error",
							description: error.message,
						});
					}
				}
			},
		});

	// Update ref for use in onData callback
	setMessagesRef.current = setMessages;

	const searchParams = useSearchParams();
	const query = searchParams.get("query");

	const [hasAppendedQuery, setHasAppendedQuery] = useState(false);

	useEffect(() => {
		if (query && !hasAppendedQuery) {
			sendMessage({
				role: "user" as const,
				parts: [{ type: "text", text: query }],
			});

			setHasAppendedQuery(true);
			window.history.replaceState({}, "", `/chat/${id}`);
		}
	}, [query, sendMessage, hasAppendedQuery, id]);

	const [attachments, setAttachments] = useState<Attachment[]>([]);

	useAutoResume({
		autoResume,
		initialMessages,
		resumeStream,
	});

	useMessagePolling({
		chatId: id,
		messages,
		setMessages,
		status,
		onNewMessages,
	});

	return (
		<>
			<div className="overscroll-behavior-contain flex h-full min-w-0 touch-pan-y flex-col bg-background">
				<Messages messages={messages} status={status} />

				{!isReadonly && (
					<div className="sticky bottom-0 z-1 mx-auto flex w-full max-w-4xl gap-2 border-t-0 bg-background px-2 pb-3 md:px-4 md:pb-4">
						<MultimodalInput
							attachments={attachments}
							chatId={id}
							input={input}
							messages={messages}
							sendMessage={sendMessage}
							setAttachments={setAttachments}
							setInput={setInput}
							setMessages={setMessages}
							status={status}
							stop={stop}
						/>
					</div>
				)}
			</div>

			<AlertDialog
				onOpenChange={setShowCreditCardAlert}
				open={showCreditCardAlert}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Activate AI Gateway</AlertDialogTitle>
						<AlertDialogDescription>
							This application requires{" "}
							{isProductionEnvironment ? "the owner" : "you"} to activate Vercel
							AI Gateway.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							onClick={() => {
								window.open(
									"https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai%3Fmodal%3Dadd-credit-card",
									"_blank",
								);
								window.location.href = "/";
							}}
						>
							Activate
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
