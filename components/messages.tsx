import type { UseChatHelpers } from "@ai-sdk/react";
import equal from "fast-deep-equal";
import { ArrowDownIcon } from "lucide-react";
import { memo, useEffect, useRef } from "react";
import { useMessages } from "@/hooks/use-messages";
import type { ChatMessage } from "@/modules/chats/domain";
import { Greeting } from "./greeting";
import { PreviewMessage, ThinkingMessage } from "./message";
import { Separator } from "./ui/separator";

const hourFormatter = new Intl.DateTimeFormat("en-US", {
	month: "short",
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
	timeZone: "UTC",
});

function getHourBoundary(isoString: string): number {
	const date = new Date(isoString);
	return Date.UTC(
		date.getUTCFullYear(),
		date.getUTCMonth(),
		date.getUTCDate(),
		date.getUTCHours(),
	);
}

function TimeSeparator({ dateString }: { dateString: string }) {
	return (
		<div className="flex items-center gap-3 py-2">
			<Separator className="flex-1" />
			<span className="shrink-0 text-muted-foreground text-xs">
				{hourFormatter.format(new Date(dateString))}
			</span>
			<Separator className="flex-1" />
		</div>
	);
}

interface MessagesProps {
	status: UseChatHelpers<ChatMessage>["status"];
	messages: ChatMessage[];
}

function PureMessages({ status, messages }: MessagesProps) {
	const {
		containerRef: messagesContainerRef,
		endRef: messagesEndRef,
		isAtBottom,
		scrollToBottom,
		hasSentMessage,
	} = useMessages({
		status,
	});

	const prevLengthRef = useRef(messages.length);

	useEffect(() => {
		// Only scroll when new messages are added (not on initial load or removal)
		// and user is near the bottom (within 200px threshold via isAtBottom)
		if (messages.length > prevLengthRef.current && isAtBottom) {
			scrollToBottom();
		}
		prevLengthRef.current = messages.length;
	}, [messages.length, isAtBottom, scrollToBottom]);

	return (
		<div className="relative flex-1">
			<div
				className="absolute inset-0 touch-pan-y overflow-y-auto"
				ref={messagesContainerRef}
			>
				<div className="mx-auto flex min-w-0 max-w-4xl flex-col gap-4 px-4">
					{messages.length === 0 && <Greeting />}

					{messages.map((message, index) => {
						const createdAt = message.metadata?.createdAt;
						const prevCreatedAt =
							index > 0 ? messages[index - 1]?.metadata?.createdAt : undefined;
						const showSeparator =
							createdAt &&
							(index === 0 ||
								(prevCreatedAt
									? getHourBoundary(createdAt) !==
										getHourBoundary(prevCreatedAt)
									: true));

						return (
							<div key={message.id}>
								{showSeparator && <TimeSeparator dateString={createdAt} />}
								<PreviewMessage
									isLoading={
										status === "streaming" && messages.length - 1 === index
									}
									message={message}
									requiresScrollPadding={
										hasSentMessage && index === messages.length - 1
									}
								/>
							</div>
						);
					})}

					{status === "submitted" && <ThinkingMessage />}

					<div
						className="min-h-[24px] min-w-[24px] shrink-0"
						ref={messagesEndRef}
					/>
				</div>
			</div>

			<button
				aria-label="Scroll to bottom"
				className={`absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full border bg-background p-2 shadow-lg transition-all hover:bg-muted ${
					isAtBottom
						? "pointer-events-none scale-0 opacity-0"
						: "pointer-events-auto scale-100 opacity-100"
				}`}
				onClick={() => scrollToBottom("smooth")}
				type="button"
			>
				<ArrowDownIcon className="size-4" />
			</button>
		</div>
	);
}

export const Messages = memo(PureMessages, (prevProps, nextProps) => {
	if (prevProps.status !== nextProps.status) {
		return false;
	}
	if (prevProps.messages.length !== nextProps.messages.length) {
		return false;
	}
	if (!equal(prevProps.messages, nextProps.messages)) {
		return false;
	}

	return true;
});
