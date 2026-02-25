import { describe, expect, it, vi } from "vitest";
import { asChatId } from "@/modules/kernel/domain";
import { parseUserRecord } from "@/modules/users/domain";
import { createWebhookLogRepositoryStub } from "@/tests/support/whatsapp-test-doubles";

const { mockBuildSystemPrompt, mockLogWhatsAppEvent } = vi.hoisted(() => ({
	mockBuildSystemPrompt: vi.fn(),
	mockLogWhatsAppEvent: vi.fn(),
}));

vi.mock("@/modules/ai", async (orig) => {
	const actual = await orig<typeof import("@/modules/ai")>();
	return { ...actual, buildSystemPrompt: mockBuildSystemPrompt };
});

vi.mock("@/modules/whatsapp/infrastructure/observability", async (orig) => {
	const actual =
		await orig<
			typeof import("@/modules/whatsapp/infrastructure/observability")
		>();
	return { ...actual, logWhatsAppEvent: mockLogWhatsAppEvent };
});

describe("system-prompt-resolution", () => {
	it("logs enrichment failures and still returns prompt", async () => {
		mockBuildSystemPrompt.mockImplementation(async (params) => {
			await params.resolveEnrichedFields();
			return "prompt";
		});
		const { resolveSystemPrompt } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/system-prompt-resolution"
		);

		const user = parseUserRecord({
			id: "6f1002d0-9c63-4a1a-b637-ad1e8c2bab0d",
			email: "user@example.com",
			phone: "+17147560283",
			name: "Test User",
			kind: "internal",
			status: "pre_payment",
		});

		const prompt = await resolveSystemPrompt({
			dependencies: {
				clock: { now: () => new Date("2026-01-01T00:00:00.000Z") },
				edgeConfig: {
					get: vi.fn(),
					getString: vi.fn(),
					isEnabled: vi.fn(),
				},
				isDemoPhoneNumber: () => false,
				webhookLogRepository: createWebhookLogRepositoryStub(),
				completeOnboarding: vi.fn(),
				resolveEnrichedFields: vi
					.fn()
					.mockRejectedValue(new Error("attio unavailable")),
			},
			chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
			history: [],
			user,
		});

		expect(prompt).toBe("prompt");
		expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
			"warn",
			expect.objectContaining({ event: "whatsapp.enrichment.failed" }),
		);
	});
});
