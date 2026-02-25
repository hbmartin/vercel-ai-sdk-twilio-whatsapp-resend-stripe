"use server";

import { getMessageUseCases } from "@/app/composition/messages";
import { PERMISSION_KEYS } from "@/modules/admin";
import { convertToUIMessages } from "@/modules/chats";
import { asChatId } from "@/modules/kernel/domain";
import { withAdminAction } from "../auth-utils";
import type { ChatMessagesResult } from "./contracts";

const messageUseCases = getMessageUseCases();

export async function getChatMessages({
	chatId,
}: {
	chatId: string;
}): Promise<ChatMessagesResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
			fallbackError: "Failed to get messages",
		},
		async ({ userId }) => {
			const result = await messageUseCases.getChatMessages({
				chatId: asChatId(chatId),
				userId,
			});
			return { messages: convertToUIMessages(result.messages) };
		},
	);
}
