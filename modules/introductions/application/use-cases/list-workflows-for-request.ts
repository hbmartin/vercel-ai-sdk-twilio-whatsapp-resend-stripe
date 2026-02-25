import type { IntroductionRequestId } from "../../domain";
import type {
	ConsentAttemptRecord,
	ConsentAttemptRepository,
} from "../ports/consent-attempt-repository";
import type {
	ConsentWorkflowRecord,
	ConsentWorkflowRepository,
} from "../ports/consent-workflow-repository";
import type {
	FollowUpTaskRecord,
	FollowUpTaskRepository,
} from "../ports/follow-up-task-repository";

export interface ListWorkflowsForRequestDependencies {
	consentWorkflowRepository: ConsentWorkflowRepository;
	consentAttemptRepository: ConsentAttemptRepository;
	followUpTaskRepository: FollowUpTaskRepository;
}

export interface WorkflowDetail {
	workflow: ConsentWorkflowRecord;
	attempts: ConsentAttemptRecord[];
	followUpTasks: FollowUpTaskRecord[];
}

export function createListWorkflowsForRequest(
	deps: ListWorkflowsForRequestDependencies,
) {
	return async function listWorkflowsForRequest(params: {
		requestId: IntroductionRequestId;
	}): Promise<WorkflowDetail[]> {
		const workflows = await deps.consentWorkflowRepository.listForAdmin();
		const matching = workflows.filter(
			(w) => w.introductionRequestId === params.requestId,
		);

		const details = await Promise.all(
			matching.map(async (item) => {
				const [fullWorkflow, attempts, followUpTasks] = await Promise.all([
					deps.consentWorkflowRepository.getById({ workflowId: item.id }),
					deps.consentAttemptRepository.listByWorkflowId({
						workflowId: item.id,
					}),
					deps.followUpTaskRepository.listByWorkflowId({
						workflowId: item.id,
					}),
				]);

				if (!fullWorkflow) {
					return undefined;
				}

				return { workflow: fullWorkflow, attempts, followUpTasks };
			}),
		);

		return details.filter((d): d is WorkflowDetail => d !== undefined);
	};
}
