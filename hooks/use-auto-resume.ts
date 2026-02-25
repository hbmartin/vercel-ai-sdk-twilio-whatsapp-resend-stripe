"use client";

import type { UseChatHelpers } from "@ai-sdk/react";
import { useEffect } from "react";
import type { ChatMessage } from "@/modules/chats/domain/message-types";

export interface UseAutoResumeParams {
	autoResume: boolean;
	initialMessages: ChatMessage[];
	resumeStream: UseChatHelpers<ChatMessage>["resumeStream"];
}

export function useAutoResume({
	autoResume,
	initialMessages,
	resumeStream,
}: UseAutoResumeParams) {
	// biome-ignore lint/correctness/useExhaustiveDependencies: intentionally run once on mount
	useEffect(() => {
		if (!autoResume) {
			return;
		}

		const mostRecentMessage = initialMessages.at(-1);

		if (mostRecentMessage?.role === "user") {
			resumeStream();
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
}
