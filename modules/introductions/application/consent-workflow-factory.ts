import type { Logger } from "@/modules/kernel/observability";
import type { ConsentAttemptRepository } from "./ports/consent-attempt-repository";
import type { ConsentWorkflowRepository } from "./ports/consent-workflow-repository";
import type { FollowUpTaskRepository } from "./ports/follow-up-task-repository";
import type { IntroductionRequestRepository } from "./ports/introduction-request-repository";
import type { TemplateConfigurationRepository } from "./ports/template-configuration-repository";
import { createAdvanceToNextCandidate } from "./use-cases/advance-to-next-candidate";
import { createApproveAndQueueCandidates } from "./use-cases/approve-and-queue-candidates";
import { createCheckConsentWorkflowStatus } from "./use-cases/check-consent-workflow-status";
import { createConfirmConnection } from "./use-cases/confirm-connection";
import { createConsentButtonInterceptor } from "./use-cases/create-consent-button-interceptor";
import { createGetPendingInteractionStage } from "./use-cases/get-pending-interaction-stage";
import { createListWorkflowsForRequest } from "./use-cases/list-workflows-for-request";
import { createLookupIntroRequestsForUser } from "./use-cases/lookup-intro-requests-for-user";
import {
	createProcessFollowUps,
	type SendFollowUpMessageFn,
} from "./use-cases/process-follow-ups";
import { createRecordConsentResponse } from "./use-cases/record-consent-response";
import { createRecordFeedback } from "./use-cases/record-feedback";
import {
	createSendIntroductionFromWorkflow,
	type SendIntroductionFn,
} from "./use-cases/send-introduction-from-workflow";
import type { ConsentAttemptId } from "../domain";

export interface ConsentWorkflowUseCases {
	approveAndQueueCandidates: ReturnType<typeof createApproveAndQueueCandidates>;
	recordConsentResponse: ReturnType<typeof createRecordConsentResponse>;
	confirmConnection: ReturnType<typeof createConfirmConnection>;
	recordFeedback: ReturnType<typeof createRecordFeedback>;
	sendIntroductionFromWorkflow: ReturnType<
		typeof createSendIntroductionFromWorkflow
	>;
	listWorkflowsForRequest: ReturnType<typeof createListWorkflowsForRequest>;
	processFollowUps: ReturnType<typeof createProcessFollowUps>;
	consentButtonInterceptor: ReturnType<typeof createConsentButtonInterceptor>;
	lookupIntroRequestsForUser: ReturnType<
		typeof createLookupIntroRequestsForUser
	>;
	checkConsentWorkflowStatus: ReturnType<
		typeof createCheckConsentWorkflowStatus
	>;
}

export interface ConsentWorkflowDependencies {
	consentWorkflowRepository: ConsentWorkflowRepository;
	consentAttemptRepository: ConsentAttemptRepository;
	followUpTaskRepository: FollowUpTaskRepository;
	introductionRequestRepository: IntroductionRequestRepository;
	templateConfigurationRepository: TemplateConfigurationRepository;
	requestConsentFromCandidate: (params: {
		attemptId: ConsentAttemptId;
	}) => Promise<void>;
	sendIntroduction: SendIntroductionFn;
	sendFollowUpMessage: SendFollowUpMessageFn;
	logger: Logger;
	clock: { now: () => Date };
}

function createCoreUseCases(deps: ConsentWorkflowDependencies) {
	const sendIntroductionFromWorkflow = createSendIntroductionFromWorkflow({
		consentWorkflowRepository: deps.consentWorkflowRepository,
		consentAttemptRepository: deps.consentAttemptRepository,
		introductionRequestRepository: deps.introductionRequestRepository,
		followUpTaskRepository: deps.followUpTaskRepository,
		sendIntroduction: deps.sendIntroduction,
		logger: deps.logger,
		clock: deps.clock,
	});

	const advanceToNextCandidate = createAdvanceToNextCandidate({
		consentAttemptRepository: deps.consentAttemptRepository,
		consentWorkflowRepository: deps.consentWorkflowRepository,
		requestConsentFromCandidate: deps.requestConsentFromCandidate,
		logger: deps.logger,
		clock: deps.clock,
	});

	const recordConsentResponse = createRecordConsentResponse({
		consentAttemptRepository: deps.consentAttemptRepository,
		consentWorkflowRepository: deps.consentWorkflowRepository,
		advanceToNextCandidate,
		sendIntroductionFromWorkflow,
		logger: deps.logger,
		clock: deps.clock,
	});

	const confirmConnection = createConfirmConnection({
		consentWorkflowRepository: deps.consentWorkflowRepository,
		consentAttemptRepository: deps.consentAttemptRepository,
		followUpTaskRepository: deps.followUpTaskRepository,
		introductionRequestRepository: deps.introductionRequestRepository,
		logger: deps.logger,
		clock: deps.clock,
	});

	return {
		sendIntroductionFromWorkflow,
		recordConsentResponse,
		confirmConnection,
	};
}

export function createConsentWorkflowUseCases(
	deps: ConsentWorkflowDependencies,
): ConsentWorkflowUseCases {
	const core = createCoreUseCases(deps);

	const recordFeedback = createRecordFeedback({
		consentWorkflowRepository: deps.consentWorkflowRepository,
		consentAttemptRepository: deps.consentAttemptRepository,
		followUpTaskRepository: deps.followUpTaskRepository,
		logger: deps.logger,
		clock: deps.clock,
	});

	return {
		...core,
		approveAndQueueCandidates: createApproveAndQueueCandidates({
			consentWorkflowRepository: deps.consentWorkflowRepository,
			consentAttemptRepository: deps.consentAttemptRepository,
			introductionRequestRepository: deps.introductionRequestRepository,
			requestConsentFromCandidate: deps.requestConsentFromCandidate,
			logger: deps.logger,
			clock: deps.clock,
		}),
		recordFeedback,
		listWorkflowsForRequest: createListWorkflowsForRequest({
			consentWorkflowRepository: deps.consentWorkflowRepository,
			consentAttemptRepository: deps.consentAttemptRepository,
			followUpTaskRepository: deps.followUpTaskRepository,
		}),
		processFollowUps: createProcessFollowUps({
			consentWorkflowRepository: deps.consentWorkflowRepository,
			consentAttemptRepository: deps.consentAttemptRepository,
			followUpTaskRepository: deps.followUpTaskRepository,
			introductionRequestRepository: deps.introductionRequestRepository,
			templateConfigurationRepository: deps.templateConfigurationRepository,
			requestConsentFromCandidate: deps.requestConsentFromCandidate,
			sendFollowUpMessage: deps.sendFollowUpMessage,
			logger: deps.logger,
			clock: deps.clock,
		}),
		consentButtonInterceptor: createConsentButtonInterceptor({
			recordConsentResponse: core.recordConsentResponse,
			confirmConnection: core.confirmConnection,
			recordFeedback,
			getPendingInteractionStage: createGetPendingInteractionStage({
				consentWorkflowRepository: deps.consentWorkflowRepository,
				consentAttemptRepository: deps.consentAttemptRepository,
			}),
			logger: deps.logger,
		}),
		lookupIntroRequestsForUser: createLookupIntroRequestsForUser({
			introductionRequestRepository: deps.introductionRequestRepository,
			consentWorkflowRepository: deps.consentWorkflowRepository,
		}),
		checkConsentWorkflowStatus: createCheckConsentWorkflowStatus({
			introductionRequestRepository: deps.introductionRequestRepository,
			consentWorkflowRepository: deps.consentWorkflowRepository,
			consentAttemptRepository: deps.consentAttemptRepository,
		}),
	};
}
