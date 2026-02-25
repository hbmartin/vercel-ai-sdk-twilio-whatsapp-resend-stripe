"use server";

import { getTemplateUseCases } from "@/app/composition/whatsapp";
import { PERMISSION_KEYS } from "@/modules/admin";
import { isContentSid, parseContentSid } from "@/modules/whatsapp";
import { withAdminAction } from "../auth-utils";
import type {
	SendBulkTemplateMessagesParams,
	SendBulkTemplateMessagesResult,
} from "./contracts";

const templateUseCases = getTemplateUseCases();

export async function sendBulkTemplateMessages(
	params: SendBulkTemplateMessagesParams,
): Promise<SendBulkTemplateMessagesResult> {
	if (!isContentSid(params.contentSid)) {
		return { success: false, error: "Invalid template SID" };
	}

	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.TEMPLATES_WRITE,
			fallbackError: "Failed to send bulk template messages",
		},
		async () => {
			const mappedRecipients = params.recipients.map((r) => ({
				phone: r.phone,
				...(r.variables ? { variables: r.variables } : {}),
				...(r.id ? { id: r.id } : {}),
			}));

			const bulkParams = {
				contentSid: parseContentSid(params.contentSid),
				recipients: mappedRecipients,
			};

			const result =
				await templateUseCases.sendBulkTemplateMessages(bulkParams);

			return {
				sent: result.sent,
				failed: result.failed,
				results: result.results,
			};
		},
	);
}
