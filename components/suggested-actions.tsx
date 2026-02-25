"use client";

import type { UseChatHelpers } from "@ai-sdk/react";
import { motion } from "framer-motion";
import { memo } from "react";
import type { ChatMessage } from "@/modules/chats/domain";
import { Suggestion } from "./elements/suggestion";

interface SuggestedActionsProps {
	chatId: string;
	sendMessage: UseChatHelpers<ChatMessage>["sendMessage"];
}

function PureSuggestedActions({ chatId, sendMessage }: SuggestedActionsProps) {
	const suggestedActions = [
		"What events are coming up?",
		"Who are the kinds of people I can meet?",
		"What's the recent funding news relevant to me?",
		"How can ancient philosophy apply to investing?",
	];

	return (
		<div
			className="grid w-full gap-2 sm:grid-cols-2"
			data-testid="suggested-actions"
		>
			{suggestedActions.map((suggestedAction, index) => (
				<motion.div
					animate={{ opacity: 1, y: 0 }}
					exit={{ opacity: 0, y: 20 }}
					initial={{ opacity: 0, y: 20 }}
					key={suggestedAction}
					transition={{ delay: 0.05 * index }}
				>
					<Suggestion
						className="h-auto w-full whitespace-normal p-3 text-left"
						onClick={(suggestion) => {
							window.history.pushState({}, "", `/chat/${chatId}`);
							sendMessage({
								role: "user",
								parts: [{ type: "text", text: suggestion }],
							});
						}}
						suggestion={suggestedAction}
					>
						{suggestedAction}
					</Suggestion>
				</motion.div>
			))}
		</div>
	);
}

export const SuggestedActions = memo(
	PureSuggestedActions,
	(prevProps, nextProps) => {
		if (prevProps.chatId !== nextProps.chatId) {
			return false;
		}

		return true;
	},
);
