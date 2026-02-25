import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TwilioConfig } from "@/modules/whatsapp/config";
import { toE164PhoneNumber } from "@/modules/whatsapp/domain";

const { mockGetLazyTwilioConfig, mockLogWhatsAppEvent } = vi.hoisted(() => ({
	mockGetLazyTwilioConfig: vi.fn(),
	mockLogWhatsAppEvent: vi.fn(),
}));

vi.mock(
	"@/modules/whatsapp/infrastructure/twilio/twilio-client-factory",
	() => ({
		getLazyTwilioConfig: mockGetLazyTwilioConfig,
	}),
);

vi.mock("@/modules/whatsapp/infrastructure/observability", () => ({
	logWhatsAppEvent: mockLogWhatsAppEvent,
}));

function buildTwilioConfig(
	overrides: Partial<TwilioConfig> = {},
): TwilioConfig {
	return {
		accountSid: "AC123",
		authToken: "auth-token",
		whatsappWebhookUrl: "https://example.com/api/whatsapp",
		statusCallbackUrl: "https://example.com/api/whatsapp/status#rc=5",
		messagingServiceSid: null,
		whatsappFrom: toE164PhoneNumber("+13108072981"),
		whatsappButtonsContentSid: null,
		hasSender: true,
		...overrides,
	};
}

describe("buildTwilioMessagePayload", () => {
	let buildTwilioMessagePayload: typeof import("@/modules/whatsapp/infrastructure/twilio/message-sender/twilio-message-payload").buildTwilioMessagePayload;

	beforeEach(async () => {
		vi.clearAllMocks();
		mockGetLazyTwilioConfig.mockReturnValue(buildTwilioConfig());

		const mod = await import(
			"@/modules/whatsapp/infrastructure/twilio/message-sender/twilio-message-payload"
		);
		buildTwilioMessagePayload = mod.buildTwilioMessagePayload;
	});

	it("sets to, body, and statusCallback on the payload", () => {
		const result = buildTwilioMessagePayload({
			to: toE164PhoneNumber("+14155551234"),
			response: "Hello",
		});

		expect(result.payload.to).toBe("+14155551234");
		expect(result.payload.body).toBe("Hello");
		expect(result.payload.statusCallback).toBe(
			"https://example.com/api/whatsapp/status#rc=5",
		);
	});

	describe("from number resolution", () => {
		it("uses params.from over config.whatsappFrom", () => {
			const result = buildTwilioMessagePayload({
				to: toE164PhoneNumber("+14155551234"),
				from: toE164PhoneNumber("+19995551111"),
				response: "Hello",
			});

			expect(result.fromNumber).toBe("+19995551111");
			expect(result.payload.from).toBe("+19995551111");
		});

		it("falls back to config.whatsappFrom when params.from is undefined", () => {
			const result = buildTwilioMessagePayload({
				to: toE164PhoneNumber("+14155551234"),
				response: "Hello",
			});

			expect(result.fromNumber).toBe("+13108072981");
			expect(result.payload.from).toBe("+13108072981");
		});

		it("converts fromNumber to WhatsApp format when to has whatsapp: prefix", () => {
			const result = buildTwilioMessagePayload({
				to: "whatsapp:+14155551234" as never,
				response: "Hello",
			});

			expect(result.fromNumber).toBe("whatsapp:+13108072981");
			expect(result.payload.from).toBe("whatsapp:+13108072981");
		});

		it("converts explicit params.from to WhatsApp format when to has whatsapp: prefix", () => {
			const result = buildTwilioMessagePayload({
				to: "whatsapp:+14155551234" as never,
				from: toE164PhoneNumber("+19995551111"),
				response: "Hello",
			});

			expect(result.fromNumber).toBe("whatsapp:+19995551111");
			expect(result.payload.from).toBe("whatsapp:+19995551111");
		});

		it("does not convert fromNumber when to is plain E164", () => {
			mockGetLazyTwilioConfig.mockReturnValue(
				buildTwilioConfig({
					whatsappFrom: toE164PhoneNumber("+13108072981"),
				}),
			);

			const result = buildTwilioMessagePayload({
				to: toE164PhoneNumber("+14155551234"),
				response: "Hello",
			});

			expect(result.fromNumber).toBe("+13108072981");
		});
	});

	describe("missing from number warning", () => {
		it("logs a warning when no from number is available", () => {
			mockGetLazyTwilioConfig.mockReturnValue(
				buildTwilioConfig({ whatsappFrom: null }),
			);

			const correlation = {
				chatId: "chat-123" as never,
				messageId: "msg-456" as never,
			};

			const result = buildTwilioMessagePayload({
				to: toE164PhoneNumber("+14155551234"),
				response: "Hello",
				correlation,
			});

			expect(result.fromNumber).toBeUndefined();
			expect(result.payload.from).toBeUndefined();
			expect(mockLogWhatsAppEvent).toHaveBeenCalledWith("warn", {
				event: "twilio.outbound.missing_from",
				direction: "outbound",
				chatId: "chat-123",
				messageId: "msg-456",
				toNumber: "+14155551234",
				details: {
					messagingServiceSid: undefined,
					configuredWhatsappFrom: null,
					reason:
						"No from number specified - Messaging Service may route to wrong channel",
				},
			});
		});

		it("does not log when from number is present", () => {
			const result = buildTwilioMessagePayload({
				to: toE164PhoneNumber("+14155551234"),
				response: "Hello",
			});

			expect(result.fromNumber).toBeDefined();
			expect(mockLogWhatsAppEvent).not.toHaveBeenCalled();
		});
	});

	describe("messagingServiceSid", () => {
		it("sets messagingServiceSid on payload when configured", () => {
			mockGetLazyTwilioConfig.mockReturnValue(
				buildTwilioConfig({ messagingServiceSid: "MG123" }),
			);

			const result = buildTwilioMessagePayload({
				to: toE164PhoneNumber("+14155551234"),
				response: "Hello",
			});

			expect(result.payload.messagingServiceSid).toBe("MG123");
			expect(result.messagingServiceSid).toBe("MG123");
		});

		it("omits messagingServiceSid from payload when null in config", () => {
			mockGetLazyTwilioConfig.mockReturnValue(
				buildTwilioConfig({ messagingServiceSid: null }),
			);

			const result = buildTwilioMessagePayload({
				to: toE164PhoneNumber("+14155551234"),
				response: "Hello",
			});

			expect(result.payload.messagingServiceSid).toBeUndefined();
			expect(result.messagingServiceSid).toBeUndefined();
		});

		it("returns messagingServiceSid alongside from number", () => {
			mockGetLazyTwilioConfig.mockReturnValue(
				buildTwilioConfig({ messagingServiceSid: "MG456" }),
			);

			const result = buildTwilioMessagePayload({
				to: "whatsapp:+14155551234" as never,
				response: "Hello",
			});

			expect(result.payload.messagingServiceSid).toBe("MG456");
			expect(result.payload.from).toBe("whatsapp:+13108072981");
		});
	});

	describe("correlation passthrough on warning", () => {
		it("spreads correlation fields into the warning log", () => {
			mockGetLazyTwilioConfig.mockReturnValue(
				buildTwilioConfig({
					whatsappFrom: null,
					messagingServiceSid: "MG789",
				}),
			);

			buildTwilioMessagePayload({
				to: toE164PhoneNumber("+14155551234"),
				response: "Hello",
				correlation: {
					chatId: "c1" as never,
					messageId: "m1" as never,
				},
			});

			expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
				"warn",
				expect.objectContaining({
					chatId: "c1",
					messageId: "m1",
					details: expect.objectContaining({
						messagingServiceSid: "MG789",
					}),
				}),
			);
		});

		it("handles undefined correlation gracefully", () => {
			mockGetLazyTwilioConfig.mockReturnValue(
				buildTwilioConfig({ whatsappFrom: null }),
			);

			buildTwilioMessagePayload({
				to: toE164PhoneNumber("+14155551234"),
				response: "Hello",
			});

			expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
				"warn",
				expect.objectContaining({
					event: "twilio.outbound.missing_from",
					toNumber: "+14155551234",
				}),
			);
		});
	});
});
