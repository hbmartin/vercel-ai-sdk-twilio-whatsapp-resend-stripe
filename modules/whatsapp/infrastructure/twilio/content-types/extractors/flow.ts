import type { TemplateFlow } from "../../../../domain";
import { WhatsAppFlowsContentSchema } from "../schemas";

export function extractFlow(
	types: Record<string, unknown>,
): TemplateFlow | undefined {
	const content = types["whatsapp/flows"];
	if (!content) {
		return;
	}

	const parsed = WhatsAppFlowsContentSchema.safeParse(content);
	if (!parsed.success) {
		return;
	}

	const data = parsed.data;

	const action = data.actions?.[0];
	if (action?.flow_id && action.flow_token && action.title) {
		return {
			flowId: action.flow_id,
			flowToken: action.flow_token,
			buttonText: action.title,
			...(action.first_page_id && { firstPageId: action.first_page_id }),
			...(data.media && { mediaUrl: data.media }),
			...(data.subtitle && { subtitle: data.subtitle }),
		};
	}

	if (data.flowId && data.flowToken && data.buttonText) {
		return {
			flowId: data.flowId,
			flowToken: data.flowToken,
			buttonText: data.buttonText,
			...(data.flowFirstPageId && { firstPageId: data.flowFirstPageId }),
			...(data.mediaUrl && { mediaUrl: data.mediaUrl }),
			...(data.subtitle && { subtitle: data.subtitle }),
		};
	}

	return;
}
