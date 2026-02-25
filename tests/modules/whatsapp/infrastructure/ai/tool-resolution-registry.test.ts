import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

const { mockLogWhatsAppEvent } = vi.hoisted(() => ({
	mockLogWhatsAppEvent: vi.fn(),
}));

vi.mock("@/modules/whatsapp/infrastructure/observability", () => ({
	logWhatsAppEvent: mockLogWhatsAppEvent,
}));

describe("tool-resolution-registry", () => {
	it("resolves a tool result using the matching descriptor", async () => {
		const { createToolResolutionRegistry } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/tool-resolution-registry"
		);

		const registry = createToolResolutionRegistry([
			{
				toolName: "sendPaymentLink",
				schema: z.object({ status: z.literal("success"), value: z.string() }),
				successOutcome: "success",
				resolve: (output) => ({
					response: `Result: ${output.value}`,
					outcome: "success" as const,
				}),
			},
		]);

		const result = registry.resolveResponseFromToolResults([
			{
				toolName: "sendPaymentLink",
				output: { status: "success", value: "42" },
			},
		]);

		expect(result).toEqual([
			{
				response: "Result: 42",
				toolName: "sendPaymentLink",
				outcome: "success",
			},
		]);
	});

	it("returns null for unknown tool names", async () => {
		const { createToolResolutionRegistry } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/tool-resolution-registry"
		);

		const registry = createToolResolutionRegistry([]);

		const result = registry.resolveResponseFromToolResults([
			{ toolName: "unknown", output: {} },
		]);

		expect(result).toBeNull();
	});

	it("returns null and logs when schema validation fails", async () => {
		mockLogWhatsAppEvent.mockClear();
		const { createToolResolutionRegistry } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/tool-resolution-registry"
		);

		const registry = createToolResolutionRegistry([
			{
				toolName: "requestIntro",
				schema: z.object({
					status: z.literal("submitted"),
					required: z.string(),
				}),
				successOutcome: "submitted",
				resolve: () => ({ response: "ok", outcome: "submitted" as const }),
			},
		]);

		const result = registry.resolveResponseFromToolResults([
			{ toolName: "requestIntro", output: { wrong: true } },
		]);

		expect(result).toBeNull();
		expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
			"warn",
			expect.objectContaining({ event: "whatsapp.tool.parse_failed" }),
		);
	});

	it("identifies failed resolutions by comparing outcome to successOutcome", async () => {
		const { createToolResolutionRegistry } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/tool-resolution-registry"
		);

		const registry = createToolResolutionRegistry([
			{
				toolName: "completeOnboarding",
				schema: z.object({ outcome: z.string() }),
				successOutcome: "saved",
				resolve: () => ({ response: "r", outcome: "saved" as const }),
			},
		]);

		expect(
			registry.isFailedToolResolution({
				toolName: "completeOnboarding",
				outcome: "saved",
				response: "",
			}),
		).toBe(false);

		expect(
			registry.isFailedToolResolution({
				toolName: "completeOnboarding",
				outcome: "error",
				response: "",
			}),
		).toBe(true);
	});

	it("treats unknown tool names as failures in isFailedToolResolution", async () => {
		const { createToolResolutionRegistry } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/tool-resolution-registry"
		);

		const registry = createToolResolutionRegistry([]);

		expect(
			registry.isFailedToolResolution({
				toolName: "ghost",
				outcome: "ok",
				response: "",
			}),
		).toBe(true);
	});

	it("resolves all matching tool results and skips unknown ones", async () => {
		const { createToolResolutionRegistry } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/tool-resolution-registry"
		);

		const registry = createToolResolutionRegistry([
			{
				toolName: "requestIntro",
				schema: z.object({ status: z.literal("submitted"), v: z.number() }),
				successOutcome: "submitted",
				resolve: (output) => ({
					response: `got ${output.v}`,
					outcome: "submitted" as const,
				}),
			},
		]);

		const result = registry.resolveResponseFromToolResults([
			{ toolName: "unknown", output: {} },
			{ toolName: "requestIntro", output: { status: "submitted", v: 7 } },
		]);

		expect(result).toEqual([
			{ response: "got 7", toolName: "requestIntro", outcome: "submitted" },
		]);
	});

	it("resolves multiple distinct tool results in order", async () => {
		const { createToolResolutionRegistry } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/tool-resolution-registry"
		);

		const registry = createToolResolutionRegistry([
			{
				toolName: "requestIntro",
				schema: z.object({ status: z.literal("submitted"), v: z.number() }),
				successOutcome: "submitted",
				resolve: (output) => ({
					response: `intro ${output.v}`,
					outcome: "submitted" as const,
				}),
			},
			{
				toolName: "sendPaymentLink",
				schema: z.object({ status: z.literal("success"), url: z.string() }),
				successOutcome: "success",
				resolve: (output) => ({
					response: `link ${output.url}`,
					outcome: "success" as const,
				}),
			},
		]);

		const result = registry.resolveResponseFromToolResults([
			{ toolName: "requestIntro", output: { status: "submitted", v: 3 } },
			{
				toolName: "sendPaymentLink",
				output: { status: "success", url: "https://x" },
			},
		]);

		expect(result).toEqual([
			{ response: "intro 3", toolName: "requestIntro", outcome: "submitted" },
			{
				response: "link https://x",
				toolName: "sendPaymentLink",
				outcome: "success",
			},
		]);
	});

	it("keeps the first descriptor and logs when duplicate toolName is registered", async () => {
		mockLogWhatsAppEvent.mockClear();
		const { createToolResolutionRegistry } = await import(
			"@/modules/whatsapp/infrastructure/ai/responder/tool-resolution-registry"
		);

		const registry = createToolResolutionRegistry([
			{
				toolName: "requestIntro",
				schema: z.object({ status: z.literal("submitted"), v: z.number() }),
				successOutcome: "submitted",
				resolve: (output) => ({
					response: `first ${output.v}`,
					outcome: "submitted" as const,
				}),
			},
			{
				toolName: "requestIntro",
				schema: z.object({ status: z.literal("submitted"), v: z.number() }),
				successOutcome: "submitted",
				resolve: (output) => ({
					response: `second ${output.v}`,
					outcome: "submitted" as const,
				}),
			},
		]);

		const result = registry.resolveResponseFromToolResults([
			{ toolName: "requestIntro", output: { status: "submitted", v: 7 } },
		]);

		expect(result).toEqual([
			{ response: "first 7", toolName: "requestIntro", outcome: "submitted" },
		]);
		expect(mockLogWhatsAppEvent).toHaveBeenCalledWith(
			"warn",
			expect.objectContaining({
				event: "whatsapp.tool.duplicate_descriptor",
				direction: "internal",
				details: expect.objectContaining({
					toolName: "requestIntro",
					duplicateIndex: 1,
				}),
			}),
		);
	});
});
