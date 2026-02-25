import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { MessageId, MessageSid } from "@/modules/kernel/domain";
import type { MessageRepository } from "@/modules/messages";

export async function markMessageSent(params: {
	messageRepository: MessageRepository;
	messageId: MessageId;
	currentMetadata: Record<string, unknown>;
	messageSid: MessageSid;
	clock: Clock;
}): Promise<void> {
	await params.messageRepository.updateMetadata({
		id: params.messageId,
		metadata: {
			...params.currentMetadata,
			sendStatus: "sent",
			messageSid: params.messageSid,
			sendError: null,
			sentAt: params.clock.now().toISOString(),
		},
	});
}

export async function markMessageFailed(params: {
	messageRepository: MessageRepository;
	messageId: MessageId;
	currentMetadata: Record<string, unknown>;
	error: string;
}): Promise<void> {
	await params.messageRepository.updateMetadata({
		id: params.messageId,
		metadata: {
			...params.currentMetadata,
			sendStatus: "failed",
			messageSid: null,
			sendError: params.error,
			sentAt: null,
		},
	});
}
