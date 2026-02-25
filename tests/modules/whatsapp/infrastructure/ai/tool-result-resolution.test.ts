import { describe, expect, it, vi } from "vitest";
import { requestIntroResultSchema } from "@/modules/ai";
import type { ToolResolutionDescriptor } from "@/modules/whatsapp/infrastructure/ai/responder/tool-resolution-registry";

const { mockLogWhatsAppEvent } = vi.hoisted(() => ({
	mockLogWhatsAppEvent: vi.fn(),
}));

vi.mock("@/modules/whatsapp/infrastructure/observability", () => ({
	logWhatsAppEvent: mockLogWhatsAppEvent,
}));

describe("tool-result-resolution", () => {
	it("resolves sendPaymentLink success tool output", async () => {
		const { resolveResponseFromToolResults } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/tool-result-resolution"
		);
		const result = resolveResponseFromToolResults([
			{
				toolName: "sendPaymentLink",
				output: { status: "success", url: "https://example.com/pay" },
			},
		]);

		expect(result).toEqual([
			{
				response:
					"Here's your complimentary access pass: https://example.com/pay",
				toolName: "sendPaymentLink",
				outcome: "success",
			},
		]);
	});

	it("resolves sendPaymentLink failure with sanitized message and logs error", async () => {
		mockLogWhatsAppEvent.mockClear();
		const { resolveResponseFromToolResults } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/tool-result-resolution"
		);
		const result = resolveResponseFromToolResults([
			{
				toolName: "sendPaymentLink",
				output: {
					status: "failure",
					error: "Stripe API key expired: sk_TEST_abc123",
				},
			},
		]);

		expect(result).toEqual([
			{
				response:
					"I couldn't send your payment link right now. Please try again or contact support.",
				toolName: "sendPaymentLink",
				outcome: "failure",
			},
		]);
		expect(result?.[0]?.response).not.toContain("Stripe");
		expect(result?.[0]?.response).not.toContain("sk_TEST");
		expect(mockLogWhatsAppEvent).toHaveBeenCalledWith("warn", {
			event: "whatsapp.tool.send_payment_link_failed",
			direction: "internal",
			details: { error: "Stripe API key expired: sk_TEST_abc123" },
		});
	});

	it("resolves sendPaymentLink failure without error field", async () => {
		mockLogWhatsAppEvent.mockClear();
		const { resolveResponseFromToolResults } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/tool-result-resolution"
		);
		const result = resolveResponseFromToolResults([
			{
				toolName: "sendPaymentLink",
				output: { status: "failure" },
			},
		]);

		expect(result).toEqual([
			{
				response:
					"I couldn't send your payment link right now. Please try again or contact support.",
				toolName: "sendPaymentLink",
				outcome: "failure",
			},
		]);
		expect(mockLogWhatsAppEvent).not.toHaveBeenCalledWith(
			"warn",
			expect.objectContaining({
				event: "whatsapp.tool.send_payment_link_failed",
			}),
		);
	});

	it("returns null and logs when tool output is malformed", async () => {
		const { resolveResponseFromToolResults } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/tool-result-resolution"
		);
		const result = resolveResponseFromToolResults([
			{ toolName: "sendPaymentLink", output: { nope: true } },
		]);

		expect(result).toBeNull();
		expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
			"warn",
			expect.objectContaining({ event: "whatsapp.tool.parse_failed" }),
		);
	});

	it("resolves requestIntro submitted output", async () => {
		const { resolveResponseFromToolResults } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/tool-result-resolution"
		);
		const result = resolveResponseFromToolResults([
			{
				toolName: "requestIntro",
				output: { status: "submitted", requestId: "request-1" },
			},
		]);

		expect(result).toEqual([
			{
				response:
					"Let me work on that and I'll get back to you when I have some good matches.",
				toolName: "requestIntro",
				outcome: "submitted",
			},
		]);
	});

	it("resolves requestIntro limit_reached output", async () => {
		const { resolveResponseFromToolResults } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/tool-result-resolution"
		);
		const result = resolveResponseFromToolResults([
			{
				toolName: "requestIntro",
				output: { status: "limit_reached", limit: 3 },
			},
		]);

		expect(result).toEqual([
			{
				response:
					"You've reached the maximum number of open introduction requests (3). Please wait for existing requests to be fulfilled.",
				toolName: "requestIntro",
				outcome: "limit_reached",
			},
		]);
	});

	it("ignores unknown tools and resolves the first typed tool result", async () => {
		const { resolveResponseFromToolResults } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/tool-result-resolution"
		);
		const result = resolveResponseFromToolResults([
			{ toolName: "unknownTool", output: { status: "ignored" } },
			{
				toolName: "requestIntro",
				output: { status: "submitted", requestId: "request-2" },
			},
		]);

		expect(result).toEqual([
			{
				response:
					"Let me work on that and I'll get back to you when I have some good matches.",
				toolName: "requestIntro",
				outcome: "submitted",
			},
		]);
	});

	it("keeps descriptor outcomes tool-specific at compile time", () => {
		const invalidOutcomeDescriptor = {
			toolName: "requestIntro",
			schema: requestIntroResultSchema,
			successOutcome: "submitted",
			// @ts-expect-error - requestIntro cannot resolve with a sendPaymentLink outcome
			resolve: (_output) => {
				return { response: "Invalid", outcome: "success" };
			},
		} satisfies ToolResolutionDescriptor<"requestIntro">;

		expect(invalidOutcomeDescriptor.toolName).toBe("requestIntro");
	});
});
