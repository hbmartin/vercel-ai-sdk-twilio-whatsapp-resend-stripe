import type { Span } from "@opentelemetry/api";
import type { ChatId } from "@/modules/kernel/domain";
import type { InboundMessage } from "../../../domain";

export function setSpanBaseAttributes(
	span: Span,
	payload: InboundMessage,
	requestUrl: string,
): void {
	span.setAttribute("whatsapp.message_sid", payload.messageSid);
	if (payload.waId) {
		span.setAttribute("whatsapp.wa_id", payload.waId);
	}
	span.setAttribute("whatsapp.request_url", requestUrl);
}

export function setSpanChatId(span: Span, chatId?: ChatId): void {
	if (chatId) {
		span.setAttribute("whatsapp.chat_id", chatId);
	}
}
