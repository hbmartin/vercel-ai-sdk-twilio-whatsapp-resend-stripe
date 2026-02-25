import { describe, expect, it, vi } from "vitest";
import { asChatId } from "@/modules/chats";
import {
	asMessageId,
	asMessageSid,
	toE164PhoneNumber,
} from "@/modules/kernel/domain";
import { parseUserRecord } from "@/modules/users/domain";
import { asWhatsAppWaId } from "@/modules/whatsapp/domain";
import { createWhatsAppAiResponder } from "@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder";
import {
	createScriptedLanguageModel,
	createTextResult,
	createToolCallResult,
} from "@/tests/support/mock-llm-harness";
import { createWebhookLogRepositoryStub } from "@/tests/support/whatsapp-test-doubles";

function buildEdgeConfig() {
	return {
		getString: vi.fn().mockResolvedValue(null),
		get: vi.fn().mockResolvedValue(null),
		isEnabled: vi.fn().mockResolvedValue(false),
	};
}

describe("createWhatsAppAiResponder mega integration", () => {
	it("executes a full tool-call loop via a scripted provider", async () => {
		const harness = createScriptedLanguageModel({
			steps: [
				{
					label: "request completeOnboarding",
					assert: (options) => {
						expect(
							options.prompt.some((message) => message.role === "system"),
						).toBe(true);
					},
					result: createToolCallResult({
						toolCallId: "tool-call-1",
						toolName: "completeOnboarding",
						input: {
							summary: "High-intent operator",
							profile: {
								industryExpertise: ["AI"],
								connectionPreferences: "founders",
								socialStyle: "small groups",
								geographicPreferences: ["SF"],
								conversationTopics: ["go to market"],
								goals90d: "close pilot",
							},
						},
					}),
				},
				{
					label: "empty text after tool",
					assert: (options) => {
						expect(
							options.prompt.some((message) => message.role === "tool"),
						).toBe(true);
					},
					result: createTextResult(""),
				},
			],
		});

		const responder = createWhatsAppAiResponder({
			languageModel: harness.model,
			clock: { now: () => new Date("2026-02-12T20:52:18.326Z") },
			edgeConfig: buildEdgeConfig(),
			isDemoPhoneNumber: () => false,
			webhookLogRepository: createWebhookLogRepositoryStub(),
			completeOnboarding: async () => ({
				outcome: "saved",
				paymentLink: {
					status: "none",
					reason: "not_needed",
				},
			}),
			resolveEnrichedFields: async () => undefined,
		});

		const response = await responder.generateResponse({
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			inboundMessageId: asMessageId("msg-1"),
			history: [{ role: "user", content: "I am ready to finish onboarding" }],
			payload: {
				messageSid: asMessageSid("SM646b253a869ebaa9927143441fbde79c"),
				fromNumber: toE164PhoneNumber("+17147560283"),
				toNumber: toE164PhoneNumber("+13108072981"),
				body: "can i pay now?",
				waId: asWhatsAppWaId("17147560283"),
				numMedia: 0,
				attachments: [],
			},
			user: parseUserRecord({
				id: "6f1002d0-9c63-4a1a-b637-ad1e8c2bab0d",
				email: "user@example.com",
				phone: "+17147560283",
				name: "Test User",
				kind: "internal",
				status: "pre_payment",
			}),
		});

		expect(response).toContain("Your profile is all set");
		harness.assertComplete();
	});
});
