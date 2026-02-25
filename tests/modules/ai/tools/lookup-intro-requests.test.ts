import { describe, expect, it, vi } from "vitest";
import { createLookupIntroRequestsTool } from "@/modules/ai/tools/lookup-intro-requests";
import type { LookupIntroRequestsUseCase } from "@/modules/ai/tools/lookup-intro-requests-contract";
import { asUserId } from "@/modules/kernel/domain";

const USER_ID = asUserId("user-1");

function createTool(useCase: LookupIntroRequestsUseCase) {
	return createLookupIntroRequestsTool({
		userId: USER_ID,
		lookupIntroRequests: useCase,
	});
}

describe("createLookupIntroRequestsTool", () => {
	it("returns found status when requests exist", async () => {
		const useCase: LookupIntroRequestsUseCase = vi.fn().mockResolvedValue({
			requests: [
				{
					requestId: "req-1",
					summary: "Looking for a fintech expert",
					introsMade: 1,
					createdAt: "2026-01-15T00:00:00Z",
					workflowStatus: "active_consent",
				},
			],
		});
		const tool = createTool(useCase);

		const result = await tool.execute(
			{},
			{
				toolCallId: "t1",
				messages: [],
				abortSignal: AbortSignal.timeout(5000),
			},
		);

		expect(result).toEqual({
			status: "found",
			requests: [
				{
					requestId: "req-1",
					summary: "Looking for a fintech expert",
					introsMade: 1,
					createdAt: "2026-01-15T00:00:00Z",
					workflowStatus: "active_consent",
				},
			],
		});
		expect(useCase).toHaveBeenCalledWith({ userId: USER_ID });
	});

	it("returns none status when no requests exist", async () => {
		const useCase: LookupIntroRequestsUseCase = vi
			.fn()
			.mockResolvedValue({ requests: [] });
		const tool = createTool(useCase);

		const result = await tool.execute(
			{},
			{
				toolCallId: "t1",
				messages: [],
				abortSignal: AbortSignal.timeout(5000),
			},
		);

		expect(result).toEqual({ status: "none" });
	});

	it("returns error status on unexpected failure", async () => {
		const useCase: LookupIntroRequestsUseCase = vi
			.fn()
			.mockRejectedValue(new Error("DB connection failed"));
		const tool = createTool(useCase);

		const result = await tool.execute(
			{},
			{
				toolCallId: "t1",
				messages: [],
				abortSignal: AbortSignal.timeout(5000),
			},
		);

		expect(result).toEqual({ status: "error" });
	});
});
