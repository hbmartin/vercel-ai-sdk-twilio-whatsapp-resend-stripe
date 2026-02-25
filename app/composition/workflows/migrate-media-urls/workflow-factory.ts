import "server-only";

import { receiveTranscriptMessageAndRespond } from "@/modules/whatsapp/application/use-cases/whatsapp-webhook/receive-and-respond";
import type { InboundMessage } from "@/modules/whatsapp/domain";
import { getWhatsAppWebhookDeps } from "../../whatsapp-webhook-deps";

export function getBoundReceiveTranscriptMessageAndRespond() {
	const deps = getWhatsAppWebhookDeps();
	return {
		messenger: deps.messenger,
		receiveTranscriptMessageAndRespond: (inboundMessage: InboundMessage) =>
			receiveTranscriptMessageAndRespond(deps, inboundMessage),
	};
}
