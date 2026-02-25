import type { UserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import {
	type ConsentAttemptId,
	type ConsentWorkflowId,
	computeNextConnectionFollowUpAt,
	computeNextFeedbackFollowUpAt,
	computeNextFollowUpAt,
	isTerminalWorkflowState,
	MAX_FOLLOW_UP_ATTEMPTS,
	type WorkflowState,
} from "../../domain";
import type { ConsentAttemptRepository } from "../ports/consent-attempt-repository";
import type {
	ConsentWorkflowRecord,
	ConsentWorkflowRepository,
} from "../ports/consent-workflow-repository";
import type { FollowUpTaskRepository } from "../ports/follow-up-task-repository";
import type { IntroductionRequestRepository } from "../ports/introduction-request-repository";
import type { TemplateConfigurationRepository } from "../ports/template-configuration-repository";

export type SendFollowUpMessageFn = (params: {
	userId: UserId;
	contentSid: string;
}) => Promise<void>;

export interface ProcessFollowUpsDependencies {
	consentWorkflowRepository: ConsentWorkflowRepository;
	consentAttemptRepository: ConsentAttemptRepository;
	followUpTaskRepository: FollowUpTaskRepository;
	introductionRequestRepository: IntroductionRequestRepository;
	templateConfigurationRepository: TemplateConfigurationRepository;
	requestConsentFromCandidate: (params: {
		attemptId: ConsentAttemptId;
	}) => Promise<void>;
	sendFollowUpMessage: SendFollowUpMessageFn;
	logger: Logger;
	clock: { now: () => Date };
}

export interface ProcessFollowUpsResult {
	processedCount: number;
	expiredWhatsAppCount: number;
}

export function createProcessFollowUps(deps: ProcessFollowUpsDependencies) {
	return async function processFollowUps(): Promise<ProcessFollowUpsResult> {
		const now = deps.clock.now();
		const expiredWhatsAppCount = await escalateExpiredWhatsApp(deps, now);
		const processedCount = await processDueWorkflows(deps, now);

		deps.logger.info({
			event: "process_follow_ups.completed",
			details: { processedCount, expiredWhatsAppCount },
		});

		return { processedCount, expiredWhatsAppCount };
	};
}

async function processDueWorkflows(
	deps: ProcessFollowUpsDependencies,
	now: Date,
): Promise<number> {
	const dueWorkflows = await deps.consentWorkflowRepository.listDueForFollowUp({
		now,
	});

	let processedCount = 0;
	await dueWorkflows.reduce<Promise<void>>(async (previous, workflow) => {
		await previous;

		try {
			await processWorkflowFollowUp(deps, workflow, now);
			processedCount += 1;
		} catch (error) {
			deps.logger.error({
				event: "process_follow_ups.workflow_processing_failed",
				error: error instanceof Error ? error.message : String(error),
				exception: error instanceof Error ? error : undefined,
				details: { workflowId: workflow.id },
			});
		}
	}, Promise.resolve());

	return processedCount;
}

async function escalateExpiredWhatsApp(
	deps: ProcessFollowUpsDependencies,
	now: Date,
): Promise<number> {
	const expired = await deps.consentAttemptRepository.listExpiredWhatsApp({
		now,
	});

	await Promise.all(
		expired.map(async (attempt) => {
			await deps.consentAttemptRepository.updateStatus({
				attemptId: attempt.id,
				status: "requested_email_fallback",
				expectedVersion: attempt.attemptVersion,
				fields: { fallbackRequestedAt: now },
			});

			deps.logger.info({
				event: "process_follow_ups.whatsapp_expired_escalated",
				details: {
					attemptId: attempt.id,
					workflowId: attempt.workflowId,
				},
			});
		}),
	);

	return expired.length;
}

type WorkflowFollowUpInput = Pick<
	ConsentWorkflowRecord,
	| "id"
	| "status"
	| "followUpAttemptCount"
	| "activeAttemptId"
	| "introductionRequestId"
>;

async function processWorkflowFollowUp(
	deps: ProcessFollowUpsDependencies,
	workflow: WorkflowFollowUpInput,
	now: Date,
): Promise<void> {
	const newCount = workflow.followUpAttemptCount + 1;

	if (newCount > MAX_FOLLOW_UP_ATTEMPTS) {
		const terminalStatus = resolveTerminalStatusForStage(workflow.status);
		await deps.consentWorkflowRepository.updateStatus({
			workflowId: workflow.id,
			status: terminalStatus,
			fields: { exhaustedAt: now },
		});
		deps.logger.info({
			event: "process_follow_ups.max_attempts_reached",
			details: {
				workflowId: workflow.id,
				attemptCount: newCount,
				terminalStatus,
			},
		});
		return;
	}

	await dispatchStageFollowUp(deps, workflow, now);

	const freshWorkflow = await deps.consentWorkflowRepository.getById({
		workflowId: workflow.id,
	});
	if (!freshWorkflow || isTerminalWorkflowState(freshWorkflow.status)) {
		deps.logger.info({
			event: "process_follow_ups.skipped_terminal",
			details: {
				workflowId: workflow.id,
				status: freshWorkflow?.status ?? "deleted",
			},
		});
		return;
	}

	const nextFollowUp = computeNextFollowUpForStage(
		freshWorkflow.status,
		newCount,
		now,
	);

	await deps.consentWorkflowRepository.updateStatus({
		workflowId: freshWorkflow.id,
		status: freshWorkflow.status,
		fields: {
			followUpAttemptCount: newCount,
			nextFollowUpAt: nextFollowUp,
		},
	});

	deps.logger.info({
		event: "process_follow_ups.follow_up_scheduled",
		details: {
			workflowId: workflow.id,
			attemptCount: newCount,
			nextFollowUpAt: nextFollowUp,
			stage: freshWorkflow.status,
		},
	});
}

function resolveTerminalStatusForStage(status: WorkflowState): WorkflowState {
	switch (status) {
		case "awaiting_feedback":
			return "closed_feedback_incomplete";
		default:
			return "closed_no_response";
	}
}

function computeNextFollowUpForStage(
	status: WorkflowState,
	attemptCount: number,
	now: Date,
): Date | undefined {
	switch (status) {
		case "awaiting_connection_confirmation":
			return computeNextConnectionFollowUpAt(attemptCount, now);
		case "awaiting_feedback":
			return computeNextFeedbackFollowUpAt(attemptCount, now);
		default:
			return computeNextFollowUpAt(attemptCount, now);
	}
}

async function dispatchStageFollowUp(
	deps: ProcessFollowUpsDependencies,
	workflow: WorkflowFollowUpInput,
	now: Date,
): Promise<void> {
	switch (workflow.status) {
		case "queue_pending":
			await dispatchQueuePending(deps, workflow);
			break;
		case "awaiting_connection_confirmation":
			await dispatchConnectionCheckFollowUp(deps, workflow, now);
			break;
		case "awaiting_feedback":
			await dispatchFeedbackFollowUp(deps, workflow, now);
			break;
		default:
			break;
	}
}

async function dispatchQueuePending(
	deps: ProcessFollowUpsDependencies,
	workflow: WorkflowFollowUpInput,
): Promise<void> {
	if (!workflow.activeAttemptId) {
		return;
	}
	try {
		await deps.requestConsentFromCandidate({
			attemptId: workflow.activeAttemptId,
		});
	} catch (error) {
		deps.logger.error({
			event: "process_follow_ups.consent_request_failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error instanceof Error ? error : undefined,
		});
	}
}

interface ResolvedParticipants {
	requesterUserId: UserId;
	candidateUserId: UserId;
}

async function resolveParticipants(
	deps: ProcessFollowUpsDependencies,
	workflow: WorkflowFollowUpInput,
): Promise<ResolvedParticipants | undefined> {
	const requestDetail = await deps.introductionRequestRepository.getDetail({
		requestId: workflow.introductionRequestId,
	});
	if (!requestDetail) {
		return undefined;
	}

	const attempts = await deps.consentAttemptRepository.listByWorkflowId({
		workflowId: workflow.id,
	});
	const consentedAttempts = attempts.filter((a) => a.status === "consented");
	if (consentedAttempts.length > 1) {
		deps.logger.warn({
			event: "process_follow_ups.multiple_consented_attempts_found",
			details: {
				workflowId: workflow.id,
				consentedAttemptIds: consentedAttempts.map((attempt) => attempt.id),
			},
		});
	}
	const consentedAttempt = consentedAttempts[0];
	if (!consentedAttempt) {
		return undefined;
	}

	return {
		requesterUserId: requestDetail.request.requesterUserId,
		candidateUserId: consentedAttempt.candidateUserId,
	};
}

async function dispatchConnectionCheckFollowUp(
	deps: ProcessFollowUpsDependencies,
	workflow: WorkflowFollowUpInput,
	now: Date,
): Promise<void> {
	const participants = await resolveParticipants(deps, workflow);
	if (!participants) {
		deps.logger.warn({
			event: "process_follow_ups.connection_check.participants_not_found",
			details: { workflowId: workflow.id },
		});
		return;
	}

	const templateConfig =
		await deps.templateConfigurationRepository.getByActionKey({
			actionKey: "connection_check",
		});
	if (!templateConfig) {
		deps.logger.error({
			event: "process_follow_ups.connection_check.template_not_configured",
			details: { actionKey: "connection_check" },
		});
		return;
	}

	await sendFollowUpToParticipants({
		deps,
		workflowId: workflow.id,
		participants,
		taskType: "connection_check",
		contentSid: templateConfig.contentSid,
		now,
	});

	deps.logger.info({
		event: "process_follow_ups.connection_check.dispatched",
		details: { workflowId: workflow.id },
	});
}

async function dispatchFeedbackFollowUp(
	deps: ProcessFollowUpsDependencies,
	workflow: WorkflowFollowUpInput,
	now: Date,
): Promise<void> {
	const participants = await resolveParticipants(deps, workflow);
	if (!participants) {
		deps.logger.warn({
			event: "process_follow_ups.feedback_request.participants_not_found",
			details: { workflowId: workflow.id },
		});
		return;
	}

	const templateConfig =
		await deps.templateConfigurationRepository.getByActionKey({
			actionKey: "feedback_request",
		});
	if (!templateConfig) {
		deps.logger.error({
			event: "process_follow_ups.feedback_request.template_not_configured",
			details: { actionKey: "feedback_request" },
		});
		return;
	}

	await sendFollowUpToParticipants({
		deps,
		workflowId: workflow.id,
		participants,
		taskType: "feedback_request",
		contentSid: templateConfig.contentSid,
		now,
	});

	deps.logger.info({
		event: "process_follow_ups.feedback_request.dispatched",
		details: { workflowId: workflow.id },
	});
}

async function sendFollowUpToParticipants(params: {
	deps: ProcessFollowUpsDependencies;
	workflowId: ConsentWorkflowId;
	participants: ResolvedParticipants;
	taskType: "connection_check" | "feedback_request";
	contentSid: string;
	now: Date;
}): Promise<void> {
	const { deps, workflowId, participants, taskType, contentSid, now } = params;

	await deps.followUpTaskRepository.createBatch({
		tasks: [
			{
				workflowId,
				participantUserId: participants.requesterUserId,
				participantRole: "requester",
				taskType,
				dueAt: now,
			},
			{
				workflowId,
				participantUserId: participants.candidateUserId,
				participantRole: "target",
				taskType,
				dueAt: now,
			},
		],
	});

	const recipients = [
		{ role: "requester" as const, userId: participants.requesterUserId },
		{ role: "target" as const, userId: participants.candidateUserId },
	];

	const results = await Promise.allSettled(
		recipients.map(async (recipient) => {
			deps.logger.info({
				event: `process_follow_ups.${taskType}.message_send_started`,
				details: {
					workflowId,
					participantRole: recipient.role,
					userId: recipient.userId,
				},
			});

			await deps.sendFollowUpMessage({
				userId: recipient.userId,
				contentSid,
			});

			deps.logger.info({
				event: `process_follow_ups.${taskType}.message_send_succeeded`,
				details: {
					workflowId,
					participantRole: recipient.role,
					userId: recipient.userId,
				},
			});
		}),
	);

	results.forEach((result, index) => {
		if (result.status === "rejected") {
			deps.logger.error({
				event: `process_follow_ups.${taskType}.message_send_failed`,
				error:
					result.reason instanceof Error
						? result.reason.message
						: String(result.reason),
				exception: result.reason instanceof Error ? result.reason : undefined,
				details: {
					workflowId,
					participantRole: recipients[index]?.role,
					userId: recipients[index]?.userId,
				},
			});
		}
	});
}
