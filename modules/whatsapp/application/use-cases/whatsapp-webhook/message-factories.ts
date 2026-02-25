import type { NormalizedEmail } from "@/modules/kernel";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import {
	asMessageId,
	type ChatId,
	type E164PhoneNumber,
	type UserId,
} from "@/modules/kernel/domain";
import type { Message, MessageSourceValue } from "@/modules/messages";
import { MESSAGE_SOURCE_VALUES } from "@/modules/messages";
import type {
	InboundMessage,
	WhatsAppNumber,
	WhatsAppWaId,
} from "../../../domain";

interface TextPart {
	type: "text";
	text: string;
}
function buildTextParts(body: string | undefined): TextPart[] {
	if (body === undefined) {
		return [];
	}
	const trimmed = body.trim();
	if (!trimmed) {
		return [];
	}
	return [{ type: "text", text: trimmed }];
}

export function mapInboundMessageToDatabaseMessage(params: {
	chatId: ChatId;
	payload: InboundMessage;
	idGenerator: IdGenerator;
	clock: Clock;
}): Message {
	// TODO: support other content parts
	return {
		id:
			params.payload.dbMessageId ?? asMessageId(params.idGenerator.generate()),
		chatId: params.chatId,
		role: "user",
		source: MESSAGE_SOURCE_VALUES.whatsapp,
		parts: buildTextParts(params.payload.body),
		attachments: params.payload.attachments,
		metadata: {
			direction: "inbound",
			messageSid: params.payload.messageSid,
			profileName: params.payload.profileName,
			waId: params.payload.waId,
			numMedia: params.payload.numMedia,
			fromNumber: params.payload.fromNumber,
		},
		createdAt: params.clock.now(),
	};
}

export function createOutboundMessage(params: {
	chatId: ChatId;
	messageText: string;
	toNumber: WhatsAppNumber | E164PhoneNumber;
	fromNumber?: WhatsAppNumber | E164PhoneNumber;
	source?: MessageSourceValue;
	authorId?: UserId;
	authorEmail?: NormalizedEmail;
	waId?: WhatsAppWaId;
	idGenerator: IdGenerator;
	clock: Clock;
}): { message: Message; metadata: Record<string, unknown> } {
	const metadata: Record<string, unknown> = {
		direction: "outbound",
		sendStatus: "pending",
		toNumber: params.toNumber,
	};

	if (params.fromNumber) {
		metadata["fromNumber"] = params.fromNumber;
	}
	if (params.authorId) {
		metadata["authorId"] = params.authorId;
	}
	if (params.authorEmail) {
		metadata["authorEmail"] = params.authorEmail;
	}
	if (params.waId) {
		metadata["waId"] = params.waId;
	}

	return {
		message: {
			id: asMessageId(params.idGenerator.generate()),
			chatId: params.chatId,
			role: "assistant",
			source: params.source ?? MESSAGE_SOURCE_VALUES.whatsapp,
			parts: [{ type: "text", text: params.messageText }],
			attachments: [],
			metadata,
			createdAt: params.clock.now(),
		},
		metadata,
	};
}
