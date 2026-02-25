"use server";

import { getTemplateUseCases } from "@/app/composition/whatsapp";
import { PERMISSION_KEYS } from "@/modules/admin";
import { isContentSid, parseContentSid } from "@/modules/whatsapp";
import { withAdminAction } from "../auth-utils";
import type {
	SendTemplateMessageParams,
	SendTemplateMessageResult,
} from "./contracts";

const templateUseCases = getTemplateUseCases();

export async function sendTemplateMessage(
	params: SendTemplateMessageParams,
): Promise<SendTemplateMessageResult> {
	if (!isContentSid(params.contentSid)) {
		return { success: false, error: "Invalid template SID" };
	}

	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.TEMPLATES_WRITE,
			fallbackError: "Failed to send template message",
		},
		async () => {
			const result = await templateUseCases.sendTemplateMessage({
				contentSid: parseContentSid(params.contentSid),
				to: params.to,
				...(params.variables ? { variables: params.variables } : {}),
			});

			return {
				messageSid: result.messageSid,
				to: result.to,
			};
		},
	);
}
