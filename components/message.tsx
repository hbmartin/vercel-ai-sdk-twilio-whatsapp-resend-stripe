"use client";
import equal from "fast-deep-equal";
import { memo } from "react";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "@/modules/chats/domain";
import { MessageContent } from "./elements/message";
import { Response } from "./elements/response";
import { SparklesIcon, UserIcon } from "./icons";
import { MessageReasoning } from "./message-reasoning";
import { PreviewAttachment } from "./preview-attachment";

function renderReasoningPart(
	part: Extract<ChatMessage["parts"][number], { type: "reasoning" }>,
	partKey: string,
	isLoading: boolean,
): React.ReactNode {
	if (!part.text?.trim()) {
		return null;
	}
	return (
		<MessageReasoning
			isLoading={isLoading}
			key={partKey}
			reasoning={part.text}
		/>
	);
}

function renderTextPartView(
	part: Extract<ChatMessage["parts"][number], { type: "text" }>,
	partKey: string,
	role: ChatMessage["role"],
): React.ReactNode {
	return (
		<div key={partKey}>
			<MessageContent
				className={cn({
					"w-fit break-words rounded-2xl px-3 py-2 text-right text-white":
						role === "user",
					"bg-transparent px-0 py-0 text-left": role === "assistant",
				})}
				data-testid="message-content"
				style={role === "user" ? { backgroundColor: "#006cff" } : undefined}
			>
				<Response>{part.text}</Response>
			</MessageContent>
		</div>
	);
}

const PurePreviewMessage = ({
	message,
	isLoading,
	requiresScrollPadding: _requiresScrollPadding,
}: {
	message: ChatMessage;
	isLoading: boolean;
	requiresScrollPadding: boolean;
}) => {
	const attachmentsFromMessage = message.parts.filter(
		(part) => part.type === "file",
	);

	return (
		<div
			className="group/message fade-in w-full animate-in duration-200"
			data-role={message.role}
			data-testid={`message-${message.role}`}
		>
			<div
				className={cn("flex w-full items-start gap-2 md:gap-3", {
					"justify-end": message.role === "user",
					"justify-start": message.role === "assistant",
				})}
			>
				{message.role === "assistant" && (
					<div className="-mt-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-background ring-1 ring-border">
						{message.metadata?.source === "admin" ? (
							<UserIcon />
						) : (
							<SparklesIcon size={14} />
						)}
					</div>
				)}

				<div
					className={cn("flex flex-col", {
						"gap-2 md:gap-4": message.parts?.some(
							(p) => p.type === "text" && p.text?.trim(),
						),
						"w-full":
							message.role === "assistant" &&
							message.parts?.some((p) => p.type === "text" && p.text?.trim()),
						"max-w-[calc(100%-2.5rem)] sm:max-w-[min(fit-content,80%)]":
							message.role === "user",
					})}
				>
					{attachmentsFromMessage.length > 0 && (
						<div
							className="flex flex-row justify-end gap-2"
							data-testid="message-attachments"
						>
							{attachmentsFromMessage.map((attachment) => (
								<PreviewAttachment
									attachment={{
										name: attachment.filename ?? "file",
										contentType: attachment.mediaType,
										url: attachment.url,
									}}
									key={attachment.url}
									variant="message"
								/>
							))}
						</div>
					)}

					{message.parts?.map((part, index) => {
						const { type } = part;
						const key = `message-${message.id}-part-${index}`;

						if (type === "reasoning") {
							return renderReasoningPart(part, key, isLoading);
						}

						if (type === "text") {
							return renderTextPartView(part, key, message.role);
						}

						return null;
					})}
				</div>
			</div>
		</div>
	);
};

export const PreviewMessage = memo(
	PurePreviewMessage,
	(prevProps, nextProps) => {
		if (prevProps.isLoading !== nextProps.isLoading) {
			return false;
		}
		if (prevProps.message.id !== nextProps.message.id) {
			return false;
		}
		if (prevProps.requiresScrollPadding !== nextProps.requiresScrollPadding) {
			return false;
		}
		if (!equal(prevProps.message.parts, nextProps.message.parts)) {
			return false;
		}

		return true;
	},
);

export const ThinkingMessage = () => (
	<div
		className="group/message fade-in w-full animate-in duration-300"
		data-role="assistant"
		data-testid="message-assistant-loading"
	>
		<div className="flex items-start justify-start gap-3">
			<div className="-mt-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-background ring-1 ring-border">
				<div className="animate-pulse">
					<SparklesIcon size={14} />
				</div>
			</div>

			<div className="flex w-full flex-col gap-2 md:gap-4">
				<div className="flex items-center gap-1 p-0 text-muted-foreground text-sm">
					<span className="animate-pulse">Thinking</span>
					<span className="inline-flex">
						<span className="animate-bounce [animation-delay:0ms]">.</span>
						<span className="animate-bounce [animation-delay:150ms]">.</span>
						<span className="animate-bounce [animation-delay:300ms]">.</span>
					</span>
				</div>
			</div>
		</div>
	</div>
);
