"use server";

import { getAdminUseCases } from "@/app/composition/admin";
import { PERMISSION_KEYS } from "@/modules/admin";
import { convertToUIMessages } from "@/modules/chats";
import { asChatId, type ChatId } from "@/modules/kernel/domain";
import { withAdminAction } from "../auth-utils";
import type { ChatMessagesResult } from "./contracts";

const adminUseCases = getAdminUseCases();

function parseSinceDate(
	sinceDate: Date | string | undefined,
): Date | undefined {
	if (sinceDate === undefined) {
		return;
	}
	if (sinceDate instanceof Date) {
		return sinceDate;
	}
	const parsed = new Date(sinceDate);
	if (!Number.isNaN(parsed.valueOf())) {
		return parsed;
	}
	return;
}

export async function getAdminChatMessages(
	chatId: ChatId,
	sinceDate?: Date | string,
): Promise<ChatMessagesResult> {
	const parsedSinceDate = parseSinceDate(sinceDate);
	if (sinceDate !== undefined && parsedSinceDate === undefined) {
		return { success: false, error: "Invalid sinceDate" };
	}
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
			fallbackError: "Failed to get messages",
		},
		async ({ userId }) => {
			const messagesResult = await adminUseCases.getAdminChatMessages({
				actorUserId: userId,
				chatId: asChatId(chatId),
				...(parsedSinceDate ? { since: parsedSinceDate } : {}),
			});

			return {
				messages: convertToUIMessages(messagesResult.messages),
			};
		},
	);
}
