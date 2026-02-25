import { describe, expect, it } from "vitest";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import { asChatId, asMessageSid } from "@/modules/kernel/domain";
import { MESSAGE_SOURCE_VALUES } from "@/modules/messages";
import { mapInboundMessageToDatabaseMessage } from "@/modules/whatsapp/application/use-cases/whatsapp-webhook/message-factories";
import type { InboundMessage } from "@/modules/whatsapp/domain";
import { toWhatsAppNumber } from "@/modules/whatsapp/domain";

const buildClock = (date = new Date("2024-03-01T12:00:00Z")): Clock => ({
	now: () => date,
});

const buildIdGenerator = (): IdGenerator => {
	let counter = 0;
	return {
		generate: () => {
			counter += 1;
			return `generated-id-${counter}`;
		},
	};
};

const buildInboundMessage = (
	overrides: Partial<InboundMessage> = {},
): InboundMessage => ({
	messageSid: asMessageSid("SM00000000000000000000000000000123"),
	fromNumber: toWhatsAppNumber("+15559876543"),
	toNumber: toWhatsAppNumber("+15551234567"),
	body: "Hello from user",
	profileName: "Test User",
	waId: undefined,
	numMedia: 0,
	attachments: [],
	...overrides,
});

describe("mapInboundMessageToDatabaseMessage", () => {
	it("includes text part when body has content", () => {
		const result = mapInboundMessageToDatabaseMessage({
			chatId: asChatId("chat-123"),
			payload: buildInboundMessage({ body: "Hello world" }),
			idGenerator: buildIdGenerator(),
			clock: buildClock(),
		});

		expect(result.parts).toEqual([{ type: "text", text: "Hello world" }]);
	});

	it("returns empty parts array when body is undefined", () => {
		const result = mapInboundMessageToDatabaseMessage({
			chatId: asChatId("chat-123"),
			payload: buildInboundMessage({ body: undefined }),
			idGenerator: buildIdGenerator(),
			clock: buildClock(),
		});

		expect(result.parts).toEqual([]);
	});

	it("returns empty parts array when body is empty string", () => {
		const result = mapInboundMessageToDatabaseMessage({
			chatId: asChatId("chat-123"),
			payload: buildInboundMessage({ body: "" }),
			idGenerator: buildIdGenerator(),
			clock: buildClock(),
		});

		expect(result.parts).toEqual([]);
	});

	it("returns empty parts array when body is whitespace only", () => {
		const result = mapInboundMessageToDatabaseMessage({
			chatId: asChatId("chat-123"),
			payload: buildInboundMessage({ body: "   \n\t  " }),
			idGenerator: buildIdGenerator(),
			clock: buildClock(),
		});

		expect(result.parts).toEqual([]);
	});

	it("preserves original body text (excluding whitespace) when body has content", () => {
		const result = mapInboundMessageToDatabaseMessage({
			chatId: asChatId("chat-123"),
			payload: buildInboundMessage({ body: "  Hello world  " }),
			idGenerator: buildIdGenerator(),
			clock: buildClock(),
		});

		expect(result.parts).toEqual([{ type: "text", text: "Hello world" }]);
	});

	it("sets correct message properties", () => {
		const clock = buildClock(new Date("2024-06-15T10:30:00Z"));
		const result = mapInboundMessageToDatabaseMessage({
			chatId: asChatId("chat-456"),
			payload: buildInboundMessage({
				body: "Test message",
				profileName: "John Doe",
				numMedia: 2,
			}),
			idGenerator: buildIdGenerator(),
			clock,
		});

		expect(result.chatId).toBe("chat-456");
		expect(result.role).toBe("user");
		expect(result.source).toBe(MESSAGE_SOURCE_VALUES.whatsapp);
		expect(result.metadata).toMatchObject({
			direction: "inbound",
			profileName: "John Doe",
			numMedia: 2,
		});
		expect(result.createdAt).toEqual(new Date("2024-06-15T10:30:00Z"));
	});
});
