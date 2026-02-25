import { describe, expect, it, vi } from "vitest";
import { createCheckConsentStatusTool } from "@/modules/ai/tools/check-consent-status";
import type { CheckConsentStatusUseCase } from "@/modules/ai/tools/check-consent-status-contract";
import { asUserId } from "@/modules/kernel/domain";

const USER_ID = asUserId("user-1");

function createTool(useCase: CheckConsentStatusUseCase) {
	return createCheckConsentStatusTool({
		userId: USER_ID,
		checkConsentStatus: useCase,
	});
}

describe("createCheckConsentStatusTool", () => {
	it("returns found status with workflow details", async () => {
		const useCase: CheckConsentStatusUseCase = vi.fn().mockResolvedValue({
			outcome: "found",
			workflowStatus: "awaiting_candidate_response",
			candidatePosition: 1,
			totalCandidates: 3,
		});
		const tool = createTool(useCase);

		const result = await tool.execute(
			{ request_id: "req-1" },
			{
				toolCallId: "t1",
				messages: [],
				abortSignal: AbortSignal.timeout(5000),
			},
		);

		expect(result).toEqual({
			status: "found",
			workflowStatus: "awaiting_candidate_response",
			candidatePosition: 1,
			totalCandidates: 3,
		});
		expect(useCase).toHaveBeenCalledWith({
			userId: USER_ID,
			requestId: "req-1",
		});
	});

	it("returns no_workflow when no active workflow exists", async () => {
		const useCase: CheckConsentStatusUseCase = vi.fn().mockResolvedValue({
			outcome: "no_workflow",
		});
		const tool = createTool(useCase);

		const result = await tool.execute(
			{ request_id: "req-1" },
			{
				toolCallId: "t1",
				messages: [],
				abortSignal: AbortSignal.timeout(5000),
			},
		);

		expect(result).toEqual({ status: "no_workflow" });
	});

	it("returns not_found when request does not exist", async () => {
		const useCase: CheckConsentStatusUseCase = vi.fn().mockResolvedValue({
			outcome: "not_found",
		});
		const tool = createTool(useCase);

		const result = await tool.execute(
			{ request_id: "nonexistent" },
			{
				toolCallId: "t1",
				messages: [],
				abortSignal: AbortSignal.timeout(5000),
			},
		);

		expect(result).toEqual({ status: "not_found" });
	});

	it("returns error status on unexpected failure", async () => {
		const useCase: CheckConsentStatusUseCase = vi
			.fn()
			.mockRejectedValue(new Error("DB error"));
		const tool = createTool(useCase);

		const result = await tool.execute(
			{ request_id: "req-1" },
			{
				toolCallId: "t1",
				messages: [],
				abortSignal: AbortSignal.timeout(5000),
			},
		);

		expect(result).toEqual({ status: "error" });
	});
});
