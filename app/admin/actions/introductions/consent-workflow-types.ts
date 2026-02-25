import type { getConsentWorkflowUseCases } from "@/app/composition/consent-workflows";
import type { ActionResult } from "../auth-utils";

export type ApproveAndQueueCandidatesResult = ActionResult<{
	result: Awaited<
		ReturnType<
			ReturnType<typeof getConsentWorkflowUseCases>["approveAndQueueCandidates"]
		>
	>;
}>;

export type ListWorkflowsForRequestResult = ActionResult<{
	workflows: Awaited<
		ReturnType<
			ReturnType<typeof getConsentWorkflowUseCases>["listWorkflowsForRequest"]
		>
	>;
}>;
