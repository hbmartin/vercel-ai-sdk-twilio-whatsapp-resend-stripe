import { describe, expect, it, vi } from "vitest";
import { createRequestIntroTool } from "@/modules/ai/tools/request-intro";
import { asUserId } from "@/modules/kernel/domain";

describe("createRequestIntroTool", () => {
	it("validates required input shape", () => {
		const tool = createRequestIntroTool({
			userId: asUserId("user-1"),
			requestIntroduction: vi.fn(),
		});
		const result = tool.inputSchema.safeParse({
			original_messages: [{ text: "I'd like an intro", channel: "chat" }],
			structured_data: { industryExpertise: ["climate"] },
		});
		expect(result.success).toBe(true);
	});

	it("maps execute input and returns submitted result", async () => {
		const requestIntroduction = vi.fn().mockResolvedValue({
			outcome: "submitted",
			requestId: "request-1",
		});
		const tool = createRequestIntroTool({
			userId: asUserId("user-1"),
			requestIntroduction,
		});

		const output = await tool.execute(
			{
				original_messages: [
					{
						message_id: "m1",
						text: "Can you intro me to fintech founders?",
						created_at: "2026-01-01T00:00:00.000Z",
						channel: "chat",
					},
				],
				structured_data: { industryExpertise: ["fintech"] },
			},
			{ toolCallId: "tc-1" },
		);

		expect(requestIntroduction).toHaveBeenCalledWith({
			requesterUserId: asUserId("user-1"),
			originalMessages: [
				{
					messageId: "m1",
					text: "Can you intro me to fintech founders?",
					createdAt: "2026-01-01T00:00:00.000Z",
					channel: "chat",
				},
			],
			structuredCriteria: { industryExpertise: ["fintech"] },
		});
		expect(output).toEqual({
			status: "submitted",
			requestId: "request-1",
		});
	});

	it("maps limit_reached outcome to limit_reached status", async () => {
		const requestIntroduction = vi
			.fn()
			.mockResolvedValue({ outcome: "limit_reached", limit: 10 });
		const tool = createRequestIntroTool({
			userId: asUserId("user-2"),
			requestIntroduction,
		});

		const output = await tool.execute(
			{
				original_messages: [{ text: "intro", channel: "chat" }],
				structured_data: {},
			},
			{ toolCallId: "tc-2" },
		);

		expect(output).toEqual({
			status: "limit_reached",
			limit: 10,
		});
	});

	it("returns a concise model output summary", () => {
		const tool = createRequestIntroTool({
			userId: asUserId("user-3"),
			requestIntroduction: vi.fn(),
		});
		const summary = tool.toModelOutput?.({
			output: { status: "submitted", requestId: "request-2" },
		});

		expect(summary).toEqual({
			type: "text",
			value:
				"Introduction request submitted successfully. Tell the user their request is now in admin review.",
		});
	});
});
