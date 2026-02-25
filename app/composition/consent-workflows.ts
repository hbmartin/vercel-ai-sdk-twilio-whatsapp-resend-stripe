import "server-only";

import { getDefaultClock } from "@/app/composition/clock";
import { getObservability } from "@/app/composition/observability";
import { createCachedFactory } from "@/app/composition/shared/singleton";
import {
	type ConsentWorkflowDependencies,
	type ConsentWorkflowUseCases,
	createConsentWorkflowUseCases,
} from "@/modules/introductions";
import { createConsentAttemptRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/consent-attempt-repository-drizzle";
import { createConsentWorkflowRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/consent-workflow-repository-drizzle";
import { createFollowUpTaskRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/follow-up-task-repository-drizzle";
import { createIntroductionRequestRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/introduction-request-repository-drizzle";
import { createTemplateConfigurationRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/template-configuration-repository-drizzle";
import { createProcessFollowUpsCronEndpoint } from "@/modules/introductions/transport/http/process-follow-ups-cron-endpoint";
import { AppError } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import { authorizeCronRequest } from "@/modules/kernel/transport";
import { getIntroductionsUseCases } from "./introductions";

export interface ConsentWorkflowUseCaseOverrides {
	consentWorkflowRepository?: ConsentWorkflowDependencies["consentWorkflowRepository"];
	consentAttemptRepository?: ConsentWorkflowDependencies["consentAttemptRepository"];
	followUpTaskRepository?: ConsentWorkflowDependencies["followUpTaskRepository"];
	introductionRequestRepository?: ConsentWorkflowDependencies["introductionRequestRepository"];
	templateConfigurationRepository?: ConsentWorkflowDependencies["templateConfigurationRepository"];
	requestConsentFromCandidate?: ConsentWorkflowDependencies["requestConsentFromCandidate"];
	sendIntroduction?: ConsentWorkflowDependencies["sendIntroduction"];
	sendFollowUpMessage?: ConsentWorkflowDependencies["sendFollowUpMessage"];
	logger?: Logger;
	clock?: ConsentWorkflowDependencies["clock"];
}

function resolveRepositories(overrides: ConsentWorkflowUseCaseOverrides) {
	const observability = getObservability();
	return {
		consentWorkflowRepository:
			overrides.consentWorkflowRepository ??
			createConsentWorkflowRepositoryDrizzle({
				logger: observability.createLogger(
					"introductions.consent-workflow.repository",
				),
			}),
		consentAttemptRepository:
			overrides.consentAttemptRepository ??
			createConsentAttemptRepositoryDrizzle({
				logger: observability.createLogger(
					"introductions.consent-attempt.repository",
				),
			}),
		followUpTaskRepository:
			overrides.followUpTaskRepository ??
			createFollowUpTaskRepositoryDrizzle({
				logger: observability.createLogger(
					"introductions.follow-up-task.repository",
				),
			}),
		introductionRequestRepository:
			overrides.introductionRequestRepository ??
			createIntroductionRequestRepositoryDrizzle({
				logger: observability.createLogger("introductions.requests.repository"),
			}),
		templateConfigurationRepository:
			overrides.templateConfigurationRepository ??
			createTemplateConfigurationRepositoryDrizzle({
				logger: observability.createLogger(
					"introductions.template-configuration.repository",
				),
			}),
	};
}

function createConsentWorkflowUseCasesWithDefaults(
	overrides: ConsentWorkflowUseCaseOverrides = {},
): ConsentWorkflowUseCases {
	const observability = getObservability();
	const clock = overrides.clock ?? getDefaultClock();
	const repos = resolveRepositories(overrides);

	return createConsentWorkflowUseCases({
		...repos,
		requestConsentFromCandidate:
			overrides.requestConsentFromCandidate ??
			((_params) => {
				throw new AppError({
					code: "introductions.consent_request_not_implemented",
					message: "requestConsentFromCandidate not yet implemented",
					category: "system",
				});
			}),
		sendIntroduction:
			overrides.sendIntroduction ?? getIntroductionsUseCases().sendIntroduction,
		sendFollowUpMessage:
			overrides.sendFollowUpMessage ??
			((_params) => {
				throw new AppError({
					code: "introductions.send_follow_up_not_implemented",
					message: "sendFollowUpMessage not yet implemented",
					category: "system",
				});
			}),
		logger:
			overrides.logger ??
			observability.createLogger("introductions.consent-workflow"),
		clock,
	});
}

export const getConsentWorkflowUseCases = createCachedFactory<
	ConsentWorkflowUseCases,
	ConsentWorkflowUseCaseOverrides
>(createConsentWorkflowUseCasesWithDefaults);

export interface ProcessFollowUpsCronOverrides {
	processFollowUps?: () => Promise<{
		processedCount: number;
		expiredWhatsAppCount: number;
	}>;
	authorizeCronRequest?: typeof authorizeCronRequest;
	logger?: Logger;
}

function createProcessFollowUpsCronEndpointWithDefaults(
	overrides: ProcessFollowUpsCronOverrides = {},
) {
	return createProcessFollowUpsCronEndpoint({
		processFollowUps:
			overrides.processFollowUps ??
			getConsentWorkflowUseCases().processFollowUps,
		authorizeCronRequest:
			overrides.authorizeCronRequest ?? authorizeCronRequest,
		logger: overrides.logger,
	});
}

export const getProcessFollowUpsCronEndpoint = createCachedFactory(
	createProcessFollowUpsCronEndpointWithDefaults,
);
