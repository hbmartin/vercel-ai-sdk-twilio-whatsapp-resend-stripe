import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	logWhatsAppEvent,
	setWhatsAppSpanAttributes,
} from "@/modules/whatsapp/infrastructure/observability";

const mocks = vi.hoisted(() => ({
	log: vi.fn(),
	getRequestContext: vi.fn(),
}));

vi.mock("@/modules/kernel/observability", () => ({
	log: (...args: unknown[]) => mocks.log(...args),
	getRequestContext: () => mocks.getRequestContext(),
}));

describe("logWhatsAppEvent", () => {
	beforeEach(() => {
		mocks.log.mockReset();
		mocks.getRequestContext.mockReset();
	});

	it("logs through the shared logger", () => {
		logWhatsAppEvent("info", { event: "test.info" });

		expect(mocks.log).toHaveBeenCalledWith(
			"whatsapp",
			"info",
			expect.objectContaining({ event: "test.info" }),
		);
	});

	it("uses requestId from context when available", () => {
		mocks.getRequestContext.mockReturnValue({ requestId: "ctx-req-id" });

		logWhatsAppEvent("info", { event: "test.info" });

		expect(mocks.log).toHaveBeenCalledWith(
			"whatsapp",
			"info",
			expect.objectContaining({ requestId: "ctx-req-id" }),
		);
	});

	it("falls back to messageSid for requestId", () => {
		mocks.getRequestContext.mockReturnValue(undefined);

		logWhatsAppEvent("info", {
			event: "test.info",
			messageSid: "SM00000000000000000000000000000123",
		});

		expect(mocks.log).toHaveBeenCalledWith(
			"whatsapp",
			"info",
			expect.objectContaining({
				requestId: "SM00000000000000000000000000000123",
			}),
		);
	});

	it("builds Sentry tags and extras", () => {
		logWhatsAppEvent("error", {
			event: "test.error",
			direction: "inbound",
			status: "failed",
			messageSid: "SM00000000000000000000000000000123",
			waId: "wa-123",
			chatId: "chat-123",
			requestUrl: "https://example.com/webhook",
			fromNumber: "+15551234567",
			toNumber: "+15559876543",
		});

		expect(mocks.log).toHaveBeenCalledWith(
			"whatsapp",
			"error",
			expect.objectContaining({
				sentryTags: expect.objectContaining({
					"whatsapp.event": "test.error",
					"whatsapp.direction": "inbound",
					"whatsapp.status": "failed",
					"whatsapp.message_sid": "SM00000000000000000000000000000123",
					"whatsapp.wa_id": "wa-123",
					"whatsapp.chat_id": "chat-123",
				}),
				sentryExtras: {
					requestUrl: "https://example.com/webhook",
					fromNumber: "+15551234567",
					toNumber: "+15559876543",
				},
			}),
		);
	});

	it("merges derived details with provided details", () => {
		logWhatsAppEvent("info", {
			event: "test.info",
			messageSid: "SM00000000000000000000000000000123",
			details: { key: "value" },
		});

		expect(mocks.log).toHaveBeenCalledWith(
			"whatsapp",
			"info",
			expect.objectContaining({
				details: {
					messageSid: "SM00000000000000000000000000000123",
					key: "value",
				},
			}),
		);
	});
});

describe("setWhatsAppSpanAttributes", () => {
	const createMockSpan = () => ({
		setAttribute: vi.fn(),
	});

	beforeEach(() => {
		mocks.getRequestContext.mockReset();
	});

	it("sets event attribute", () => {
		const span = createMockSpan();
		setWhatsAppSpanAttributes(span as never, { event: "test.event" });
		expect(span.setAttribute).toHaveBeenCalledWith(
			"whatsapp.event",
			"test.event",
		);
	});

	it("sets direction attribute", () => {
		const span = createMockSpan();
		setWhatsAppSpanAttributes(span as never, { direction: "inbound" });
		expect(span.setAttribute).toHaveBeenCalledWith(
			"whatsapp.direction",
			"inbound",
		);
	});

	it("sets messageSid attribute", () => {
		const span = createMockSpan();
		setWhatsAppSpanAttributes(span as never, {
			messageSid: "SM00000000000000000000000000000123",
		});
		expect(span.setAttribute).toHaveBeenCalledWith(
			"whatsapp.message_sid",
			"SM00000000000000000000000000000123",
		);
	});

	it("sets waId attribute", () => {
		const span = createMockSpan();
		setWhatsAppSpanAttributes(span as never, { waId: "123456" });
		expect(span.setAttribute).toHaveBeenCalledWith("whatsapp.wa_id", "123456");
	});

	it("sets chatId attribute", () => {
		const span = createMockSpan();
		setWhatsAppSpanAttributes(span as never, { chatId: "chat-123" });
		expect(span.setAttribute).toHaveBeenCalledWith(
			"whatsapp.chat_id",
			"chat-123",
		);
	});

	it("sets requestUrl attribute", () => {
		const span = createMockSpan();
		setWhatsAppSpanAttributes(span as never, {
			requestUrl: "https://example.com",
		});
		expect(span.setAttribute).toHaveBeenCalledWith(
			"whatsapp.request_url",
			"https://example.com",
		);
	});

	it("sets fromNumber attribute", () => {
		const span = createMockSpan();
		setWhatsAppSpanAttributes(span as never, { fromNumber: "+15551234567" });
		expect(span.setAttribute).toHaveBeenCalledWith(
			"whatsapp.from_number",
			"+15551234567",
		);
	});

	it("sets toNumber attribute", () => {
		const span = createMockSpan();
		setWhatsAppSpanAttributes(span as never, { toNumber: "+15559876543" });
		expect(span.setAttribute).toHaveBeenCalledWith(
			"whatsapp.to_number",
			"+15559876543",
		);
	});

	it("sets status attribute", () => {
		const span = createMockSpan();
		setWhatsAppSpanAttributes(span as never, { status: "sent" });
		expect(span.setAttribute).toHaveBeenCalledWith("whatsapp.status", "sent");
	});

	it("sets error attribute", () => {
		const span = createMockSpan();
		setWhatsAppSpanAttributes(span as never, { error: "Something failed" });
		expect(span.setAttribute).toHaveBeenCalledWith(
			"whatsapp.error",
			"Something failed",
		);
	});

	it("only sets provided attributes", () => {
		const span = createMockSpan();
		setWhatsAppSpanAttributes(span as never, { event: "test" });
		expect(span.setAttribute).toHaveBeenCalledTimes(1);
	});

	it("sets multiple attributes when provided", () => {
		const span = createMockSpan();
		setWhatsAppSpanAttributes(span as never, {
			event: "test.event",
			direction: "outbound",
			messageSid: "SM00000000000000000000000000000123",
			status: "sent",
		});
		// 5 calls: request_id (using messageSid as fallback), event, direction, messageSid, status
		expect(span.setAttribute).toHaveBeenCalledTimes(5);
	});

	it("does not set undefined attributes", () => {
		const span = createMockSpan();
		setWhatsAppSpanAttributes(span as never, {
			event: undefined,
			direction: undefined,
		});
		expect(span.setAttribute).not.toHaveBeenCalled();
	});
});
