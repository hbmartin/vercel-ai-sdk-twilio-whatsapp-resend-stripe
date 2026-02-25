import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_SYSTEM_PROMPT } from "@/modules/ai";
import {
	asChatId,
	asMessageId,
	asMessageSid,
	toE164PhoneNumber,
} from "@/modules/kernel/domain";
import { parseUserRecord } from "@/modules/users/domain";
import { asWhatsAppWaId } from "@/modules/whatsapp/domain";
import { createWebhookLogRepositoryStub } from "@/tests/support/whatsapp-test-doubles";

const {
	mockGenerateText,
	mockLogWhatsAppEvent,
	mockRecordAiLatency,
	mockRecordChatRequest,
	mockRecordTokenUsage,
} = vi.hoisted(() => ({
	mockGenerateText: vi.fn(),
	mockLogWhatsAppEvent: vi.fn(),
	mockRecordAiLatency: vi.fn(),
	mockRecordChatRequest: vi.fn(),
	mockRecordTokenUsage: vi.fn(),
}));

vi.mock("ai", async (orig) => {
	const actual = await orig<typeof import("ai")>();
	return { ...actual, generateText: mockGenerateText };
});

vi.mock("@/modules/kernel/observability", async (orig) => {
	const actual = await orig<typeof import("@/modules/kernel/observability")>();
	return {
		...actual,
		recordAiLatency: mockRecordAiLatency,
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

vi.mock("@/modules/whatsapp/infrastructure/observability", async (orig) => {
	const actual =
		await orig<
			typeof import("@/modules/whatsapp/infrastructure/observability")
		>();
	return {
		...actual,
		logWhatsAppEvent: mockLogWhatsAppEvent,
	};
});

function createDefaultDependencies(
	overrides: { isDemoPhoneNumber?: (phone: string) => boolean } = {},
) {
	return {
		clock: { now: () => new Date("2026-01-01T00:00:00.000Z") },
		edgeConfig: {
			get: vi.fn(),
			getString: vi.fn(),
			isEnabled: vi.fn(),
		},
		isDemoPhoneNumber: overrides.isDemoPhoneNumber ?? (() => false),
		webhookLogRepository: createWebhookLogRepositoryStub(),
		completeOnboarding: vi.fn(),
		resolveEnrichedFields: vi.fn().mockResolvedValue(undefined),
	};
}

function createDefaultPayload() {
	return {
		messageSid: asMessageSid("SM646b253a869ebaa9927143441fbde79c"),
		fromNumber: toE164PhoneNumber("+17147560283"),
		toNumber: toE164PhoneNumber("+13108072981"),
		body: "hello",
		waId: asWhatsAppWaId("17147560283"),
		numMedia: 0 as const,
		attachments: [] as const,
	};
}

function createDefaultUser() {
	return parseUserRecord({
		id: "6f1002d0-9c63-4a1a-b637-ad1e8c2bab0d",
		email: "user@example.com",
		phone: "+17147560283",
		name: "Test User",
		kind: "internal",
		status: "pre_payment",
	});
}

function createDefaultSpan() {
	return {
		setAttribute: vi.fn(),
		setStatus: vi.fn(),
	};
}

describe("llm-orchestration", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("records latency and token usage for successful generation", async () => {
		mockGenerateText.mockResolvedValue({
			text: "ok",
			finishReason: "stop",
			usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
			toolCalls: [],
			toolResults: [],
		});
		const { generateResponseWithSpan } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/llm-orchestration"
		);

		await generateResponseWithSpan({
			dependencies: createDefaultDependencies(),
			span: createDefaultSpan(),
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-3"),
			history: [],
			payload: createDefaultPayload(),
			user: createDefaultUser(),
		});

		expect(mockRecordChatRequest).toHaveBeenCalled();
		expect(mockRecordAiLatency).toHaveBeenCalledWith(expect.any(Number), {
			model: "chat-model",
			success: true,
		});
		expect(mockRecordTokenUsage).toHaveBeenCalledWith(15, {
			model: "chat-model",
			type: "total",
		});

		const generateTextArgs = mockGenerateText.mock.calls[0]?.[0];
		expect(generateTextArgs).toBeDefined();
		const expectedToolNames = Object.keys(
			mockGenerateText.mock.calls[0]?.[0]?.tools ?? {},
		);
		expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
			"info",
			expect.objectContaining({
				event: "whatsapp.processing.response_started",
				direction: "internal",
				details: expect.objectContaining({
					userStatus: "pre_payment",
					enabledTools: expectedToolNames,
				}),
			}),
		);
		const startedLogIndex = mockLogWhatsAppEvent.mock.calls.findIndex(
			([, payload]) =>
				payload?.event === "whatsapp.processing.response_started",
		);
		const generatedLogIndex = mockLogWhatsAppEvent.mock.calls.findIndex(
			([, payload]) =>
				payload?.event === "whatsapp.processing.response_generated",
		);
		expect(startedLogIndex).toBeGreaterThanOrEqual(0);
		expect(generatedLogIndex).toBeGreaterThanOrEqual(0);
		expect(startedLogIndex).toBeLessThan(generatedLogIndex);
	});

	describe("demo mode", () => {
		it("uses demo prompt and empty tools for demo phone numbers", async () => {
			mockGenerateText.mockResolvedValue({
				text: "demo response",
				finishReason: "stop",
				usage: { inputTokens: 5, outputTokens: 3, totalTokens: 8 },
				toolCalls: [],
				toolResults: [],
			});
			const { generateResponseWithSpan } = await import(
				"@/modules/whatsapp/infrastructure/ai/responder/llm-orchestration"
			);
			const demoPhone = toE164PhoneNumber("+17147560283");
			const isDemoPhoneNumber = vi.fn((phone: string) => phone === demoPhone);

			await generateResponseWithSpan({
				dependencies: createDefaultDependencies({
					isDemoPhoneNumber,
				}),
				span: createDefaultSpan(),
				chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
				inboundMessageId: asMessageId("msg-4"),
				history: [],
				payload: createDefaultPayload(),
				user: createDefaultUser(),
			});
			expect(isDemoPhoneNumber).toHaveBeenCalledTimes(1);
			expect(isDemoPhoneNumber).toHaveBeenCalledWith(demoPhone);
			expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
				"info",
				expect.objectContaining({
					event: "whatsapp.prompt.demo_mode",
					direction: "internal",
				}),
			);

			expect(mockGenerateText).toHaveBeenCalledWith(
				expect.objectContaining({
					system: DEMO_SYSTEM_PROMPT,
					tools: {},
					experimental_telemetry: expect.objectContaining({
						metadata: expect.objectContaining({ flow: "demo" }),
					}),
				}),
			);
		});

		it("uses normal prompt and tools for non-demo phone numbers", async () => {
			mockGenerateText.mockResolvedValue({
				text: "normal response",
				finishReason: "stop",
				usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
				toolCalls: [],
				toolResults: [],
			});
			const { generateResponseWithSpan } = await import(
				"@/modules/whatsapp/infrastructure/ai/responder/llm-orchestration"
			);
			const isDemoPhoneNumber = vi.fn(() => false);

			await generateResponseWithSpan({
				dependencies: createDefaultDependencies({
					isDemoPhoneNumber,
				}),
				span: createDefaultSpan(),
				chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
				inboundMessageId: asMessageId("msg-5"),
				history: [],
				payload: createDefaultPayload(),
				user: createDefaultUser(),
			});
			expect(isDemoPhoneNumber).toHaveBeenCalledTimes(1);
			expect(isDemoPhoneNumber).toHaveBeenCalledWith(
				toE164PhoneNumber("+17147560283"),
			);
			expect(mockLogWhatsAppEvent).not.toHaveBeenCalledWith(
				"info",
				expect.objectContaining({ event: "whatsapp.prompt.demo_mode" }),
			);

			expect(mockGenerateText).toHaveBeenCalledWith(
				expect.objectContaining({
					experimental_telemetry: expect.objectContaining({
						metadata: expect.objectContaining({ flow: "inbound-reply" }),
					}),
				}),
			);
			expect(mockGenerateText).not.toHaveBeenCalledWith(
				expect.objectContaining({ system: DEMO_SYSTEM_PROMPT }),
			);
		});
	});
});
