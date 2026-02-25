import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	asChatId,
	asMessageId,
	asMessageSid,
	toE164PhoneNumber,
} from "@/modules/kernel/domain";
import { asWhatsAppWaId, type InboundMessage } from "@/modules/whatsapp/domain";
import { createWebhookLogRepositoryStub } from "@/tests/support/whatsapp-test-doubles";

const { mockLogWhatsAppEvent } = vi.hoisted(() => ({
	mockLogWhatsAppEvent: vi.fn(),
}));

vi.mock("@/modules/whatsapp/infrastructure/observability", async (orig) => {
	const actual =
		await orig<
			typeof import("@/modules/whatsapp/infrastructure/observability")
		>();
	return { ...actual, logWhatsAppEvent: mockLogWhatsAppEvent };
});

function buildInboundMessage(): InboundMessage {
	return {
		messageSid: asMessageSid("SM646b253a869ebaa9927143441fbde79c"),
		fromNumber: toE164PhoneNumber("+17147560283"),
		toNumber: toE164PhoneNumber("+13108072981"),
		body: "hello",
		waId: asWhatsAppWaId("17147560283"),
		numMedia: 0,
		attachments: [],
	};
}

describe("response-validation", () => {
	beforeEach(() => {
		mockLogWhatsAppEvent.mockClear();
	});

	it("escalates when response is empty and no tool fallback is available", async () => {
		const { logAndValidateResponse } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/response-validation"
		);
		const repo = createWebhookLogRepositoryStub();
		const span = {
			setStatus: vi.fn(),
			setAttribute: vi.fn(),
		};

		const result = await logAndValidateResponse({
			dependencies: {
				clock: { now: () => new Date("2026-01-01T00:00:00.000Z") },
				edgeConfig: {
					get: vi.fn(),
					getString: vi.fn(),
					isEnabled: vi.fn(),
				},
				isDemoPhoneNumber: () => false,
				webhookLogRepository: repo,
				completeOnboarding: vi.fn(),
				resolveEnrichedFields: vi.fn(),
			},
			span,
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-1"),
			payload: buildInboundMessage(),
			text: "",
			finishReason: "stop",
			usage: { inputTokens: 1, outputTokens: 0, totalTokens: 1 },
			toolCalls: [],
			toolResults: [],
		});

		expect(result.success).toBe(false);
		expect(repo.save).toHaveBeenCalledWith(
			expect.objectContaining({ status: "escalation_ai_failure" }),
		);
	});

	it("logs typed tool fallback details when tool output resolves response", async () => {
		const { logAndValidateResponse } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/response-validation"
		);
		const repo = createWebhookLogRepositoryStub();
		const span = {
			setStatus: vi.fn(),
			setAttribute: vi.fn(),
		};

		const result = await logAndValidateResponse({
			dependencies: {
				clock: { now: () => new Date("2026-01-01T00:00:00.000Z") },
				edgeConfig: {
					get: vi.fn(),
					getString: vi.fn(),
					isEnabled: vi.fn(),
				},
				isDemoPhoneNumber: () => false,
				webhookLogRepository: repo,
				completeOnboarding: vi.fn(),
				resolveEnrichedFields: vi.fn(),
			},
			span,
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-2"),
			payload: buildInboundMessage(),
			text: "original model text",
			finishReason: null,
			usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
			toolCalls: [],
			toolResults: [
				{
					toolName: "sendPaymentLink",
					output: {
						status: "success",
						url: "https://example.com/pay",
					},
				},
			],
		});

		expect(result).toEqual({
			success: true,
			response:
				"Here's your complimentary access pass: https://example.com/pay",
		});
		expect(repo.save).not.toHaveBeenCalled();
		expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
			"info",
			expect.objectContaining({
				event: "whatsapp.tool.fallback_resolved",
				chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
				details: expect.objectContaining({
					toolName: "sendPaymentLink",
					outcome: "success",
					resolutions: [{ toolName: "sendPaymentLink", outcome: "success" }],
					textWasEmpty: false,
					finishReason: null,
				}),
			}),
		);
	});
});
