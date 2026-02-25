import { beforeEach, describe, expect, it, vi } from "vitest";
import { FALLBACK_RESPONSE } from "@/modules/ai";
import {
	asChatId,
	asMessageId,
	asMessageSid,
	toE164PhoneNumber,
} from "@/modules/kernel/domain";
import { parseUserRecord } from "@/modules/users/domain";
import { asWhatsAppWaId, type InboundMessage } from "@/modules/whatsapp/domain";
import { createWebhookLogRepositoryStub } from "@/tests/support/whatsapp-test-doubles";

const {
	mockGenerateText,
	mockGetRequestContext,
	mockLogWhatsAppEvent,
	mockRecordAiLatency,
	mockRecordChatMessage,
	mockRecordChatRequest,
	mockRecordTokenUsage,
	mockSetWhatsAppSpanAttributes,
	mockSpan,
} = vi.hoisted(() => ({
	mockGenerateText: vi.fn(),
	mockGetRequestContext: vi.fn(),
	mockLogWhatsAppEvent: vi.fn(),
	mockRecordAiLatency: vi.fn(),
	mockRecordChatMessage: vi.fn(),
	mockRecordChatRequest: vi.fn(),
	mockRecordTokenUsage: vi.fn(),
	mockSetWhatsAppSpanAttributes: vi.fn(),
	mockSpan: {
		setAttribute: vi.fn(),
		setStatus: vi.fn(),
		recordException: vi.fn(),
		end: vi.fn(),
	},
}));

vi.mock("ai", async (importOriginal) => {
	const actual = await importOriginal<typeof import("ai")>();
	return {
		...actual,
		generateText: mockGenerateText,
	};
});

vi.mock("@/modules/kernel/observability", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@/modules/kernel/observability")>();
	return {
		...actual,
		getRequestContext: mockGetRequestContext,
		recordAiLatency: mockRecordAiLatency,
		recordChatMessage: mockRecordChatMessage,
		recordChatRequest: mockRecordChatRequest,
		recordTokenUsage: mockRecordTokenUsage,
	};
});

vi.mock("@/modules/ai/config/providers", () => ({
	DEFAULT_CHAT_MODEL: "chat-model",
	myProvider: {
		languageModel: vi.fn().mockReturnValue({ modelId: "chat-model" }),
	},
}));

vi.mock("@/modules/whatsapp/infrastructure/observability", () => ({
	logWhatsAppEvent: mockLogWhatsAppEvent,
	setWhatsAppSpanAttributes: mockSetWhatsAppSpanAttributes,
}));

vi.mock("@opentelemetry/api", () => ({
	SpanStatusCode: { OK: "OK", ERROR: "ERROR" },
	trace: {
		getTracer: () => ({
			startSpan: () => mockSpan,
			startActiveSpan: (_name: string, callback: (span: unknown) => unknown) =>
				callback(mockSpan),
		}),
	},
}));

function buildInboundMessage(): InboundMessage {
	return {
		messageSid: asMessageSid("SM646b253a869ebaa9927143441fbde79c"),
		fromNumber: toE164PhoneNumber("+17147560283"),
		toNumber: toE164PhoneNumber("+13108072981"),
		body: "how do I join?",
		waId: asWhatsAppWaId("17147560283"),
		numMedia: 0,
		attachments: [],
	};
}

function buildUser() {
	return parseUserRecord({
		id: "6f1002d0-9c63-4a1a-b637-ad1e8c2bab0d",
		email: "user@example.com",
		phone: "+17147560283",
		name: "Test User",
		kind: "internal",
		status: "pre_payment",
	});
}

function buildEdgeConfig() {
	return {
		getString: vi.fn().mockResolvedValue(null),
		get: vi.fn().mockResolvedValue(null),
		isEnabled: vi.fn().mockResolvedValue(false),
	};
}

describe("createWhatsAppAiResponder", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockGetRequestContext.mockReturnValue(undefined);
	});

	it("passes full-capture telemetry settings with structured metadata", async () => {
		mockGetRequestContext.mockReturnValue({
			requestId: "req-123",
			service: "whatsapp",
			startTime: 1_700_000_000_000,
		});

		mockGenerateText.mockResolvedValue({
			text: "Welcome!",
			finishReason: "stop",
			usage: { inputTokens: 21, outputTokens: 9, totalTokens: 30 },
			toolCalls: [],
			toolResults: [],
		});

		const webhookLogRepository = createWebhookLogRepositoryStub();
		const { createWhatsAppAiResponder } = await import(
			"@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder"
		);

		const responder = createWhatsAppAiResponder({
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository,
		});

		const payload = buildInboundMessage();
		const user = buildUser();
		await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-telemetry"),
			history: [],
			payload,
			user,
		});

		expect(mockGenerateText).toHaveBeenCalledWith(
			expect.objectContaining({
				experimental_telemetry: expect.objectContaining({
					isEnabled: true,
					recordInputs: true,
					recordOutputs: true,
					functionId: "generate-whatsapp-response",
					metadata: expect.objectContaining({
						channel: "whatsapp",
						flow: "inbound-reply",
						requestId: "req-123",
						chatId: "fb823f46-a2e1-4525-9745-e9db86a9b137",
						messageSid: payload.messageSid,
						waId: payload.waId,
						userKind: user.kind,
						userStatus: user.status,
					}),
					tracer: expect.anything(),
				}),
			}),
		);
	});

	it("records AI metrics for successful generation", async () => {
		mockGenerateText.mockResolvedValue({
			text: "Welcome!",
			finishReason: "stop",
			usage: { inputTokens: 50, outputTokens: 20, totalTokens: 70 },
			toolCalls: [],
			toolResults: [],
		});

		const webhookLogRepository = createWebhookLogRepositoryStub();
		const { createWhatsAppAiResponder } = await import(
			"@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder"
		);

		const responder = createWhatsAppAiResponder({
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository,
		});

		await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-metrics-success"),
			history: [],
			payload: buildInboundMessage(),
			user: buildUser(),
		});

		expect(mockRecordChatRequest).toHaveBeenCalledWith({ model: "chat-model" });
		expect(mockRecordAiLatency).toHaveBeenCalledWith(expect.any(Number), {
			model: "chat-model",
			success: true,
		});
		expect(mockRecordTokenUsage).toHaveBeenCalledWith(50, {
			model: "chat-model",
			type: "input",
		});
		expect(mockRecordTokenUsage).toHaveBeenCalledWith(20, {
			model: "chat-model",
			type: "output",
		});
		expect(mockRecordTokenUsage).toHaveBeenCalledWith(70, {
			model: "chat-model",
			type: "total",
		});
		expect(mockRecordChatMessage).toHaveBeenCalledWith({
			model: "chat-model",
		});
	});

	it("records failure latency when generateText throws", async () => {
		mockGenerateText.mockRejectedValue(new Error("model timeout"));

		const webhookLogRepository = createWebhookLogRepositoryStub();
		const { createWhatsAppAiResponder } = await import(
			"@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder"
		);

		const responder = createWhatsAppAiResponder({
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository,
		});

		await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-metrics-failure"),
			history: [],
			payload: buildInboundMessage(),
			user: buildUser(),
		});

		expect(mockRecordAiLatency).toHaveBeenCalledWith(expect.any(Number), {
			model: "chat-model",
			success: false,
		});
		expect(mockRecordChatMessage).not.toHaveBeenCalled();
		expect(mockRecordTokenUsage).not.toHaveBeenCalled();
	});

	it("uses sendPaymentLink tool output when model returns empty text", async () => {
		mockGenerateText.mockResolvedValue({
			text: "",
			finishReason: "tool-calls",
			usage: { inputTokens: 100, outputTokens: 10, totalTokens: 110 },
			toolCalls: [{ toolName: "sendPaymentLink" }],
			toolResults: [
				{
					toolCallId: "call-1",
					toolName: "sendPaymentLink",
					input: {},
					output: {
						status: "success",
						url: "https://coolhaus.vercel.app/invite/token/checkout",
					},
				},
			],
		});

		const webhookLogRepository = createWebhookLogRepositoryStub();
		const { createWhatsAppAiResponder } = await import(
			"@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder"
		);

		const responder = createWhatsAppAiResponder({
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository,
		});

		const response = await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-1"),
			history: [],
			payload: buildInboundMessage(),
			user: buildUser(),
		});

		expect(response).toBe(
			"Here's your complimentary access pass: https://coolhaus.vercel.app/invite/token/checkout",
		);
		expect(webhookLogRepository.save).not.toHaveBeenCalled();
		expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
			"info",
			expect.objectContaining({
				event: "whatsapp.tool.fallback_resolved",
				details: expect.objectContaining({
					toolName: "sendPaymentLink",
					outcome: "success",
					textWasEmpty: true,
				}),
			}),
		);
		expect(mockLogWhatsAppEvent).not.toHaveBeenCalledWith(
			"warn",
			expect.objectContaining({
				event: "whatsapp.llm.invalid_response",
			}),
		);
	});

	it("uses sendPaymentLink failure fallback when model returns empty text", async () => {
		mockGenerateText.mockResolvedValue({
			text: "",
			finishReason: "tool-calls",
			usage: { inputTokens: 100, outputTokens: 10, totalTokens: 110 },
			toolCalls: [{ toolName: "sendPaymentLink" }],
			toolResults: [
				{
					toolCallId: "call-1",
					toolName: "sendPaymentLink",
					input: {},
					output: {
						status: "failure",
						error: "Twilio unavailable",
					},
				},
			],
		});

		const webhookLogRepository = createWebhookLogRepositoryStub();
		const { createWhatsAppAiResponder } = await import(
			"@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder"
		);

		const responder = createWhatsAppAiResponder({
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository,
		});

		const response = await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-1"),
			history: [],
			payload: buildInboundMessage(),
			user: buildUser(),
		});

		expect(response).toBe(
			"I couldn't send your payment link right now. Please try again or contact support.",
		);
		expect(webhookLogRepository.save).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "escalation_tool_failure",
				error: "Tool sendPaymentLink failed with outcome: failure",
			}),
		);
		expect(mockSpan.setStatus).toHaveBeenCalledWith({
			code: "ERROR",
			message: "tool_sendPaymentLink_failure",
		});
		expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
			"warn",
			expect.objectContaining({
				event: "whatsapp.tool.failure_escalation",
				details: expect.objectContaining({
					toolName: "sendPaymentLink",
					outcome: "failure",
				}),
			}),
		);
	});

	it("uses onboarding complete fallback when completeOnboarding tool returns saved with empty text", async () => {
		mockGenerateText.mockResolvedValue({
			text: "",
			finishReason: "tool-calls",
			usage: { inputTokens: 500, outputTokens: 200, totalTokens: 700 },
			toolCalls: [{ toolName: "completeOnboarding" }],
			toolResults: [
				{
					toolCallId: "call-1",
					toolName: "completeOnboarding",
					input: {},
					output: { outcome: "saved", paymentLink: { status: "none" } },
				},
			],
		});

		const webhookLogRepository = createWebhookLogRepositoryStub();
		const { createWhatsAppAiResponder } = await import(
			"@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder"
		);

		const responder = createWhatsAppAiResponder({
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository,
		});

		const response = await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-1"),
			history: [],
			payload: buildInboundMessage(),
			user: buildUser(),
		});

		expect(response).toContain("Your profile is all set");
		expect(webhookLogRepository.save).not.toHaveBeenCalled();
		expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
			"info",
			expect.objectContaining({
				event: "whatsapp.tool.fallback_resolved",
				details: expect.objectContaining({
					toolName: "completeOnboarding",
					outcome: "saved",
					textWasEmpty: true,
				}),
			}),
		);
	});

	it("includes payment link when completeOnboarding returns saved with paymentLinkUrl", async () => {
		mockGenerateText.mockResolvedValue({
			text: "",
			finishReason: "tool-calls",
			usage: { inputTokens: 500, outputTokens: 200, totalTokens: 700 },
			toolCalls: [{ toolName: "completeOnboarding" }],
			toolResults: [
				{
					toolCallId: "call-1",
					toolName: "completeOnboarding",
					input: {},
					output: {
						outcome: "saved",
						paymentLink: {
							status: "success",
							url: "https://example.com/pay/abc",
						},
					},
				},
			],
		});

		const webhookLogRepository = createWebhookLogRepositoryStub();
		const { createWhatsAppAiResponder } = await import(
			"@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder"
		);

		const responder = createWhatsAppAiResponder({
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository,
		});

		const response = await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-1"),
			history: [],
			payload: buildInboundMessage(),
			user: buildUser(),
		});

		expect(response).toContain("Your profile is all set");
		expect(response).toContain("https://example.com/pay/abc");
		expect(webhookLogRepository.save).not.toHaveBeenCalled();
	});

	it("informs user when completeOnboarding saved but payment link failed", async () => {
		mockGenerateText.mockResolvedValue({
			text: "",
			finishReason: "tool-calls",
			usage: { inputTokens: 500, outputTokens: 200, totalTokens: 700 },
			toolCalls: [{ toolName: "completeOnboarding" }],
			toolResults: [
				{
					toolCallId: "call-1",
					toolName: "completeOnboarding",
					input: {},
					output: { outcome: "saved", paymentLink: { status: "failed" } },
				},
			],
		});

		const webhookLogRepository = createWebhookLogRepositoryStub();
		const { createWhatsAppAiResponder } = await import(
			"@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder"
		);

		const responder = createWhatsAppAiResponder({
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository,
		});

		const response = await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-1"),
			history: [],
			payload: buildInboundMessage(),
			user: buildUser(),
		});

		expect(response).toContain("Your profile is all set");
		expect(response).toContain(
			"I couldn't generate your payment link right now",
		);
		expect(webhookLogRepository.save).not.toHaveBeenCalled();
		expect(mockSpan.setStatus).toHaveBeenCalledWith({ code: "OK" });
	});

	it("falls back when completeOnboarding tool returns error with empty text", async () => {
		mockGenerateText.mockResolvedValue({
			text: "",
			finishReason: "tool-calls",
			usage: { inputTokens: 500, outputTokens: 200, totalTokens: 700 },
			toolCalls: [{ toolName: "completeOnboarding" }],
			toolResults: [
				{
					toolCallId: "call-1",
					toolName: "completeOnboarding",
					input: {},
					output: { outcome: "error", error: "DB timeout" },
				},
			],
		});

		const webhookLogRepository = createWebhookLogRepositoryStub();
		const { createWhatsAppAiResponder } = await import(
			"@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder"
		);

		const responder = createWhatsAppAiResponder({
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository,
		});

		const response = await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-1"),
			history: [],
			payload: buildInboundMessage(),
			user: buildUser(),
		});

		expect(response).toBe(FALLBACK_RESPONSE);
		expect(webhookLogRepository.save).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "escalation_tool_failure",
				error: "Tool completeOnboarding failed with outcome: error",
			}),
		);
		expect(mockSpan.setStatus).toHaveBeenCalledWith({
			code: "ERROR",
			message: "tool_completeOnboarding_error",
		});
		expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
			"warn",
			expect.objectContaining({
				event: "whatsapp.tool.failure_escalation",
				details: expect.objectContaining({
					toolName: "completeOnboarding",
					outcome: "error",
				}),
			}),
		);
	});

	it("falls back when completeOnboarding tool returns not_found with empty text", async () => {
		mockGenerateText.mockResolvedValue({
			text: "",
			finishReason: "tool-calls",
			usage: { inputTokens: 500, outputTokens: 200, totalTokens: 700 },
			toolCalls: [{ toolName: "completeOnboarding" }],
			toolResults: [
				{
					toolCallId: "call-1",
					toolName: "completeOnboarding",
					input: {},
					output: { outcome: "not_found" },
				},
			],
		});

		const webhookLogRepository = createWebhookLogRepositoryStub();
		const { createWhatsAppAiResponder } = await import(
			"@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder"
		);

		const responder = createWhatsAppAiResponder({
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository,
		});

		const response = await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-1"),
			history: [],
			payload: buildInboundMessage(),
			user: buildUser(),
		});

		expect(response).toBe(FALLBACK_RESPONSE);
		expect(webhookLogRepository.save).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "escalation_tool_failure",
				error: "Tool completeOnboarding failed with outcome: not_found",
			}),
		);
		expect(mockSpan.setStatus).toHaveBeenCalledWith({
			code: "ERROR",
			message: "tool_completeOnboarding_not_found",
		});
		expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
			"warn",
			expect.objectContaining({
				event: "whatsapp.tool.failure_escalation",
				details: expect.objectContaining({
					toolName: "completeOnboarding",
					outcome: "not_found",
				}),
			}),
		);
	});

	it("logs enrichment resolution with field details", async () => {
		const enrichedFields = { company: "Acme Corp", title: "CEO" };
		const mockResolveEnrichedFields = vi.fn().mockResolvedValue(enrichedFields);

		mockGenerateText.mockResolvedValue({
			text: "Welcome!",
			finishReason: "stop",
			usage: { inputTokens: 200, outputTokens: 50, totalTokens: 250 },
			toolCalls: [],
			toolResults: [],
		});

		const webhookLogRepository = createWebhookLogRepositoryStub();
		const { createWhatsAppAiResponder } = await import(
			"@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder"
		);

		const responder = createWhatsAppAiResponder({
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository,
			completeOnboarding: vi.fn(),
			resolveEnrichedFields: mockResolveEnrichedFields,
		});

		await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-1"),
			history: [],
			payload: buildInboundMessage(),
			user: buildUser(),
		});

		expect(mockResolveEnrichedFields).toHaveBeenCalled();
		expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
			"info",
			expect.objectContaining({
				event: "whatsapp.enrichment.resolved",
				chatId: "fb823f46-a2e1-4525-9745-e9db86a9b137",
				details: expect.objectContaining({
					hasFields: true,
					fieldCount: 2,
					fieldKeys: ["company", "title"],
				}),
			}),
		);
	});

	it("logs enrichment failure and returns undefined", async () => {
		const mockResolveEnrichedFields = vi
			.fn()
			.mockRejectedValue(new Error("Attio API timeout"));

		mockGenerateText.mockResolvedValue({
			text: "Welcome!",
			finishReason: "stop",
			usage: { inputTokens: 200, outputTokens: 50, totalTokens: 250 },
			toolCalls: [],
			toolResults: [],
		});

		const webhookLogRepository = createWebhookLogRepositoryStub();
		const { createWhatsAppAiResponder } = await import(
			"@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder"
		);

		const responder = createWhatsAppAiResponder({
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository,
			completeOnboarding: vi.fn(),
			resolveEnrichedFields: mockResolveEnrichedFields,
		});

		const response = await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-1"),
			history: [],
			payload: buildInboundMessage(),
			user: buildUser(),
		});

		expect(response).toBe("Welcome!");
		expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
			"warn",
			expect.objectContaining({
				event: "whatsapp.enrichment.failed",
				chatId: "fb823f46-a2e1-4525-9745-e9db86a9b137",
				error: "Attio API timeout",
				details: expect.objectContaining({
					durationMs: expect.any(Number),
				}),
			}),
		);
	});

	it("falls back when sendPaymentLink tool returns malformed output", async () => {
		mockGenerateText.mockResolvedValue({
			text: "",
			finishReason: "tool-calls",
			usage: { inputTokens: 100, outputTokens: 10, totalTokens: 110 },
			toolCalls: [{ toolName: "sendPaymentLink" }],
			toolResults: [
				{
					toolCallId: "call-1",
					toolName: "sendPaymentLink",
					input: {},
					output: { unexpected: "shape" },
				},
			],
		});

		const webhookLogRepository = createWebhookLogRepositoryStub();
		const { createWhatsAppAiResponder } = await import(
			"@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder"
		);

		const responder = createWhatsAppAiResponder({
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository,
		});

		const response = await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-malformed"),
			history: [],
			payload: buildInboundMessage(),
			user: buildUser(),
		});

		expect(response).toBe(FALLBACK_RESPONSE);
		expect(webhookLogRepository.save).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "escalation_ai_failure",
				error: "AI response failed validation",
			}),
		);
	});

	it("falls back when completeOnboarding tool returns malformed output", async () => {
		mockGenerateText.mockResolvedValue({
			text: "",
			finishReason: "tool-calls",
			usage: { inputTokens: 100, outputTokens: 10, totalTokens: 110 },
			toolCalls: [{ toolName: "completeOnboarding" }],
			toolResults: [
				{
					toolCallId: "call-1",
					toolName: "completeOnboarding",
					input: {},
					output: undefined,
				},
			],
		});

		const webhookLogRepository = createWebhookLogRepositoryStub();
		const { createWhatsAppAiResponder } = await import(
			"@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder"
		);

		const responder = createWhatsAppAiResponder({
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository,
		});

		const response = await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-malformed"),
			history: [],
			payload: buildInboundMessage(),
			user: buildUser(),
		});

		expect(response).toBe(FALLBACK_RESPONSE);
		expect(webhookLogRepository.save).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "escalation_ai_failure",
				error: "AI response failed validation",
			}),
		);
	});

	it("falls back and logs escalation when text is empty and no tool result exists", async () => {
		mockGenerateText.mockResolvedValue({
			text: "",
			finishReason: "stop",
			usage: { inputTokens: 100, outputTokens: 0, totalTokens: 100 },
			toolCalls: [],
			toolResults: [],
		});

		const webhookLogRepository = createWebhookLogRepositoryStub();
		const { createWhatsAppAiResponder } = await import(
			"@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder"
		);

		const responder = createWhatsAppAiResponder({
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository,
		});

		const response = await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-1"),
			history: [],
			payload: buildInboundMessage(),
			user: buildUser(),
		});

		expect(response).toBe(FALLBACK_RESPONSE);
		expect(webhookLogRepository.save).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "escalation_ai_failure",
				error: "AI response failed validation",
			}),
		);
		expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
			"warn",
			expect.objectContaining({
				event: "whatsapp.llm.invalid_response",
			}),
		);
	});
});
