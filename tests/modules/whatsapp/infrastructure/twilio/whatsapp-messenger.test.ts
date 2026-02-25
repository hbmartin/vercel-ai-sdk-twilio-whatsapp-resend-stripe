import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { asMessageSid } from "@/modules/kernel/domain/ids";
import { toWhatsAppNumber } from "@/modules/whatsapp/domain/whatsapp-utils";

const mockClient = {
	messages: {
		create: vi.fn(),
	},
	conversations: {
		v1: {
			conversations: vi.fn(),
		},
	},
};

const mockClock: Clock = {
	now: () => new Date(),
};

const mocks = vi.hoisted(() => ({
	sendTypingIndicator: vi.fn(),
	sendWhatsAppMessageWithRetry: vi.fn(),
	getTwilioErrorMetadata: vi.fn(),
	createTwilioClient: vi.fn(),
}));

vi.mock(
	"@/modules/whatsapp/infrastructure/twilio/twilio-client-factory",
	() => ({
		createTwilioClient: mocks.createTwilioClient,
	}),
);

vi.mock(
	"@/modules/whatsapp/infrastructure/twilio/twilio-error-adapter",
	() => ({
		getTwilioErrorMetadata: mocks.getTwilioErrorMetadata,
	}),
);

vi.mock(
	"@/modules/whatsapp/infrastructure/twilio/twilio-typing-indicator",
	() => ({
		sendTypingIndicator: mocks.sendTypingIndicator,
	}),
);

vi.mock(
	"@/modules/whatsapp/infrastructure/twilio/twilio-message-sender",
	() => ({
		sendWhatsAppMessageWithRetry: mocks.sendWhatsAppMessageWithRetry,
	}),
);

describe("createWhatsAppMessenger", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.createTwilioClient.mockReturnValue(mockClient);
	});

	it("returns an object implementing the WhatsAppMessenger interface", async () => {
		const { createWhatsAppMessenger } = await import(
			"@/modules/whatsapp/infrastructure/twilio/whatsapp-messenger"
		);
		const messenger = createWhatsAppMessenger({ clock: mockClock });

		expect(messenger).toHaveProperty("sendTypingIndicator");
		expect(messenger).toHaveProperty("sendMessageWithRetry");
		expect(messenger).toHaveProperty("getErrorMetadata");

		expect(typeof messenger.sendTypingIndicator).toBe("function");
		expect(typeof messenger.sendMessageWithRetry).toBe("function");
		expect(typeof messenger.getErrorMetadata).toBe("function");
	});

	it("delegates sendTypingIndicator to the twilio-typing-indicator function with the shared client", async () => {
		const { createWhatsAppMessenger } = await import(
			"@/modules/whatsapp/infrastructure/twilio/whatsapp-messenger"
		);
		const messenger = createWhatsAppMessenger({ clock: mockClock });

		const messageSid = asMessageSid("SM00000000000000000000000000000123");

		mocks.sendTypingIndicator.mockResolvedValue(undefined);

		await messenger.sendTypingIndicator(messageSid);

		expect(mocks.sendTypingIndicator).toHaveBeenCalledWith(
			mockClient,
			messageSid,
		);
	});

	it("delegates sendMessageWithRetry to twilio-message-sender with the shared client and clock", async () => {
		const { createWhatsAppMessenger } = await import(
			"@/modules/whatsapp/infrastructure/twilio/whatsapp-messenger"
		);
		const messenger = createWhatsAppMessenger({ clock: mockClock });

		const params = {
			to: toWhatsAppNumber("+15551234567"),
			from: toWhatsAppNumber("+15557654321"),
			response: "Hello back!",
			correlation: {
				messageSid: asMessageSid("SM00000000000000000000000000000123"),
				waId: "15551234567",
			},
		};

		const expectedResult = {
			sid: asMessageSid("SM00000000000000000000000000000456"),
			status: "sent",
		};
		mocks.sendWhatsAppMessageWithRetry.mockResolvedValue(expectedResult);

		const result = await messenger.sendMessageWithRetry(params);

		expect(mocks.sendWhatsAppMessageWithRetry).toHaveBeenCalledWith(
			{ client: mockClient, clock: mockClock },
			params,
		);
		expect(result).toEqual(expectedResult);
	});

	it("delegates getErrorMetadata to the twilio-error-adapter function", async () => {
		const { createWhatsAppMessenger } = await import(
			"@/modules/whatsapp/infrastructure/twilio/whatsapp-messenger"
		);
		const messenger = createWhatsAppMessenger({ clock: mockClock });

		const error = new Error("Twilio error");
		const expectedMetadata = { status: 400, code: 21_211 };
		mocks.getTwilioErrorMetadata.mockReturnValue(expectedMetadata);

		const result = messenger.getErrorMetadata(error);

		expect(mocks.getTwilioErrorMetadata).toHaveBeenCalledWith(error);
		expect(result).toEqual(expectedMetadata);
	});

	it("creates client once and reuses for all operations", async () => {
		const { createWhatsAppMessenger } = await import(
			"@/modules/whatsapp/infrastructure/twilio/whatsapp-messenger"
		);
		const messenger = createWhatsAppMessenger({ clock: mockClock });

		// Client is created once during factory instantiation
		expect(mocks.createTwilioClient).toHaveBeenCalledTimes(1);

		// Multiple operations should not create new clients
		mocks.sendTypingIndicator.mockResolvedValue(undefined);
		mocks.sendWhatsAppMessageWithRetry.mockResolvedValue({
			sid: asMessageSid("SM00000000000000000000000000000456"),
			status: "sent",
		});

		await messenger.sendTypingIndicator(
			asMessageSid("SM00000000000000000000000000000001"),
		);
		await messenger.sendMessageWithRetry({
			to: toWhatsAppNumber("+15551234567"),
			from: toWhatsAppNumber("+15557654321"),
			response: "test",
			correlation: {
				messageSid: asMessageSid("SM00000000000000000000000000000123"),
				waId: "15551234567",
			},
		});
		messenger.getErrorMetadata(new Error("test error"));

		// Still only one client created
		expect(mocks.createTwilioClient).toHaveBeenCalledTimes(1);
	});

	it("allows injecting a custom client for testing", async () => {
		const { createWhatsAppMessenger } = await import(
			"@/modules/whatsapp/infrastructure/twilio/whatsapp-messenger"
		);
		const customClient = { custom: true };
		const messenger = createWhatsAppMessenger({
			clock: mockClock,
			client: customClient as never,
		});

		// Should NOT call createTwilioClient when custom client provided
		expect(mocks.createTwilioClient).not.toHaveBeenCalled();

		mocks.sendTypingIndicator.mockResolvedValue(undefined);
		await messenger.sendTypingIndicator(
			asMessageSid("SM00000000000000000000000000000001"),
		);

		// Should use the injected client
		expect(mocks.sendTypingIndicator).toHaveBeenCalledWith(
			customClient,
			asMessageSid("SM00000000000000000000000000000001"),
		);
	});
});
