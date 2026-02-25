/** biome-ignore-all lint/suspicious/useAwait: tracing */
import { trace } from "@opentelemetry/api";
import type { ChatId } from "@/modules/kernel/domain";
import { runWebhookProcessing } from "./process-webhook";
import { setSpanBaseAttributes } from "./span";
import type {
	HandleWhatsAppWebhook,
	HandleWhatsAppWebhookDependencies,
} from "./types";

export {
	createOutboundMessage,
	mapInboundMessageToDatabaseMessage,
} from "./message-factories";

const tracer = trace.getTracer("whatsapp-webhook");

export function createHandleWhatsAppWebhook(
	dependencies: HandleWhatsAppWebhookDependencies,
) {
	return async function handleWhatsAppWebhook(
		params: HandleWhatsAppWebhook.Params,
	): Promise<ChatId | undefined> {
		const { payload, requestUrl } = params;

		return tracer.startActiveSpan("process-whatsapp", async (span) => {
			setSpanBaseAttributes(span, payload, requestUrl);
			try {
				return await runWebhookProcessing({
					dependencies,
					payload,
					requestUrl,
					span,
				});
			} finally {
				span.end();
			}
		});
	};
}

export type {
	HandleWhatsAppWebhook,
	HandleWhatsAppWebhookDependencies,
	WhatsAppTransactionContext,
} from "./types";
