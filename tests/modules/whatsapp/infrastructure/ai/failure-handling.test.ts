import { describe, expect, it, vi } from "vitest";
import {
	asChatId,
	asMessageId,
	asMessageSid,
	toE164PhoneNumber,
} from "@/modules/kernel/domain";
import { asWhatsAppWaId } from "@/modules/whatsapp/domain";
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

describe("failure-handling", () => {
	function buildFailureParams(overrides: {
		error: unknown;
		span?: {
			recordException: ReturnType<typeof vi.fn>;
			setStatus: ReturnType<typeof vi.fn>;
		};
	}) {
		const repo = createWebhookLogRepositoryStub();
		const span = overrides.span ?? {
			recordException: vi.fn(),
			setStatus: vi.fn(),
		};
		return {
			params: {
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
				error: overrides.error,
				chatId: asChatId("fb823f46-a2e1-4525-9745-e9db86a9b137"),
				inboundMessageId: asMessageId("msg-2"),
				payload: {
					messageSid: asMessageSid("SM646b253a869ebaa9927143441fbde79c"),
					fromNumber: toE164PhoneNumber("+17147560283"),
					toNumber: toE164PhoneNumber("+13108072981"),
					body: "hello",
					waId: asWhatsAppWaId("17147560283"),
					numMedia: 0,
					attachments: [],
				},
			},
			repo,
			span,
		};
	}

	it("returns graceful degradation response and persists escalation", async () => {
		const { handleAiFailure } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/failure-handling"
		);
		const { params, repo } = buildFailureParams({
			error: new Error("timeout"),
		});
		const response = await handleAiFailure(params);

		expect(response.length).toBeGreaterThan(0);
		expect(repo.save).toHaveBeenCalledWith(
			expect.objectContaining({ status: "escalation_ai_failure" }),
		);
	});

	it("records exception on span for Error instances", async () => {
		const { handleAiFailure } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/failure-handling"
		);
		const error = new Error("timeout");
		const { params, span } = buildFailureParams({ error });
		await handleAiFailure(params);

		expect(span.recordException).toHaveBeenCalledWith(error);
	});

	it("wraps non-Error values before recording on span", async () => {
		const { handleAiFailure } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/failure-handling"
		);
		const { params, span } = buildFailureParams({ error: "string failure" });
		await handleAiFailure(params);

		expect(span.recordException).toHaveBeenCalledTimes(1);
		const recorded = span.recordException.mock.calls[0][0];
		expect(recorded).toBeInstanceOf(Error);
		expect(recorded.message).toBe("string failure");
	});
});
