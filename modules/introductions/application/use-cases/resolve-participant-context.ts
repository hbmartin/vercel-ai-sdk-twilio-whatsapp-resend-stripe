import type { UserId } from "@/modules/kernel/domain";
import type { WorkflowState } from "../../domain";
import type {
	ConsentAttemptRecord,
	ConsentAttemptRepository,
} from "../ports/consent-attempt-repository";
import type {
	ConsentWorkflowRecord,
	ConsentWorkflowRepository,
} from "../ports/consent-workflow-repository";

export interface ParticipantContext {
	workflow: ConsentWorkflowRecord;
	consentedAttempt: ConsentAttemptRecord;
	role: "requester" | "target";
}

export async function resolveParticipantContext(params: {
	userId: UserId;
	expectedStatus: WorkflowState;
	consentWorkflowRepository: ConsentWorkflowRepository;
	consentAttemptRepository: ConsentAttemptRepository;
}): Promise<ParticipantContext | undefined> {
	const workflow = await params.consentWorkflowRepository.getActiveForUser({
		userId: params.userId,
	});
	if (!workflow || workflow.status !== params.expectedStatus) {
		return undefined;
	}

	const attempts = await params.consentAttemptRepository.listByWorkflowId({
		workflowId: workflow.id,
	});
	const consentedAttempt = attempts.find((a) => a.status === "consented");
	if (!consentedAttempt) {
		return undefined;
	}

	const role: "requester" | "target" =
		consentedAttempt.candidateUserId === params.userId ? "target" : "requester";

	return { workflow, consentedAttempt, role };
}
