import { trace } from "@opentelemetry/api";
import type { ModelMessage } from "ai";
import type { ChatId } from "@/modules/chats";
import type { MessageId } from "@/modules/kernel/domain";
import type { User } from "@/modules/users";
import type { WhatsAppAiResponder } from "../../application/ports/whatsapp-ai-responder";
import type { InboundMessage } from "../../domain";
import type { WhatsAppAiResponderDependencies } from "./responder/contracts-dependencies";
import { generateResponseWithSpan } from "./responder/llm-orchestration";

export type { WhatsAppAiResponderDependencies } from "./responder/contracts-dependencies";

const tracer = trace.getTracer("whatsapp-ai-response");

export function createWhatsAppAiResponder(
	dependencies: WhatsAppAiResponderDependencies,
): WhatsAppAiResponder {
	return {
		generateResponse(params: {
			chatId: ChatId;
			inboundMessageId: MessageId;
			history: ModelMessage[];
			payload: InboundMessage;
			user: User;
		}): Promise<string> {
			const { chatId, inboundMessageId, history, payload, user } = params;
			return tracer.startActiveSpan("llm.generate_whatsapp_response", (span) =>
				generateResponseWithSpan({
					dependencies,
					span,
					chatId,
					inboundMessageId,
					history,
					payload,
					user,
				}).finally(() => span.end()),
			);
		},
	};
}
