"use server";

import { getAdminUseCases } from "@/app/composition/admin";
import { PERMISSION_KEYS } from "@/modules/admin";
import { convertToUIMessage } from "@/modules/chats";
import type { ChatId } from "@/modules/kernel/domain";
import { withAdminAction } from "../auth-utils";
import type { AdminChatMessage, SendAdminMessageResult } from "./contracts";

const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_MESSAGE_LENGTH = 4096;

const adminUseCases = getAdminUseCases();

function validateChatMessage(
	input: AdminChatMessage,
): { valid: true } | { valid: false; error: string } {
	if (!(input.chatId && UUID_REGEX.test(input.chatId))) {
		return { valid: false, error: "Invalid chat ID" };
	}
	if (!input.message || input.message.length === 0) {
		return { valid: false, error: "Message cannot be empty" };
	}
	if (input.message.length > MAX_MESSAGE_LENGTH) {
		return { valid: false, error: "Message exceeds maximum length" };
	}
	return { valid: true };
}

export async function sendAdminMessageForceWhatsApp(
	chatId: ChatId,
	messageText: string,
): Promise<SendAdminMessageResult> {
	const validation = validateChatMessage({ chatId, message: messageText });
	if (!validation.valid) {
		return { success: false, error: validation.error };
	}

	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.MESSAGES_WRITE,
			fallbackError: "Failed to send message",
		},
		async ({ userId, email }) => {
			const result = await adminUseCases.sendAdminWhatsAppMessage({
				actorUserId: userId,
				actorEmail: email,
				chatId,
				messageText,
			});

			const uiMessage = convertToUIMessage(result.message);

			if (result.success) {
				return {
					messageId: result.message.id,
					message: uiMessage,
					...(result.messageSid ? { messageSid: result.messageSid } : {}),
				};
			}

			return {
				messageId: result.message.id,
				message: uiMessage,
				...(result.error ? { deliveryError: result.error } : {}),
			};
		},
	);
}
