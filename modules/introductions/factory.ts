import type { EmailGateway } from "@/modules/email";
import type { Logger } from "@/modules/kernel/observability";
import type { NotificationGateway } from "@/modules/notifications";
import type { User } from "@/modules/users";
import type { WhatsAppMessenger } from "@/modules/whatsapp";
import type { IntroductionAdminRecipientRepository } from "./application/ports/introduction-admin-recipient-repository";
import type { IntroductionCandidateRepository } from "./application/ports/introduction-candidate-repository";
import type { IntroductionRepository } from "./application/ports/introduction-repository";
import type { IntroductionRequestRepository } from "./application/ports/introduction-request-repository";
import type { MutualIntroDraftGenerator } from "./application/ports/mutual-intro-draft-generator";
import { createGenerateMutualIntroDraft } from "./application/use-cases/generate-mutual-intro-draft";
import { createGetIntroductionRequestDetail } from "./application/use-cases/get-introduction-request-detail";
import { createListIntroductionRequests } from "./application/use-cases/list-introduction-requests";
import { createRequestIntroduction } from "./application/use-cases/request-introduction";
import { createSearchInternalCandidatesByName } from "./application/use-cases/search-internal-candidates-by-name";
import { createSendIntroduction } from "./application/use-cases/send-introduction";
import type { IntroductionRequestId } from "./domain";

export interface IntroductionsUseCases {
	requestIntroduction: ReturnType<typeof createRequestIntroduction>;
	listIntroductionRequests: ReturnType<typeof createListIntroductionRequests>;
	getIntroductionRequestDetail: ReturnType<
		typeof createGetIntroductionRequestDetail
	>;
	searchInternalCandidatesByName: ReturnType<
		typeof createSearchInternalCandidatesByName
	>;
	generateMutualIntroDraft: ReturnType<typeof createGenerateMutualIntroDraft>;
	sendIntroduction: ReturnType<typeof createSendIntroduction>;
}

export interface IntroductionsUseCaseDependencies {
	introductionRequestRepository: IntroductionRequestRepository;
	introductionRepository: IntroductionRepository;
	introductionCandidateRepository: IntroductionCandidateRepository;
	introductionAdminRecipientRepository: IntroductionAdminRecipientRepository;
	mutualIntroDraftGenerator: MutualIntroDraftGenerator;
	emailGateway: EmailGateway;
	notificationGateway: NotificationGateway;
	whatsAppMessenger?: WhatsAppMessenger | undefined;
	logger: Logger;
	agentName: string;
	maxOpenRequests: number;
	resolveAdminRequestUrl: (requestId: IntroductionRequestId) => string;
	resolveExternalAttributes: (
		user: User,
	) => Promise<Record<string, string> | undefined>;
}

export function createIntroductionsUseCases(
	dependencies: IntroductionsUseCaseDependencies,
): IntroductionsUseCases {
	return {
		requestIntroduction: createRequestIntroduction({
			introductionRequestRepository: dependencies.introductionRequestRepository,
			introductionAdminRecipientRepository:
				dependencies.introductionAdminRecipientRepository,
			introductionCandidateRepository:
				dependencies.introductionCandidateRepository,
			emailGateway: dependencies.emailGateway,
			logger: dependencies.logger,
			maxOpenRequests: dependencies.maxOpenRequests,
			resolveAdminRequestUrl: dependencies.resolveAdminRequestUrl,
		}),
		listIntroductionRequests: createListIntroductionRequests({
			introductionRequestRepository: dependencies.introductionRequestRepository,
		}),
		getIntroductionRequestDetail: createGetIntroductionRequestDetail({
			introductionRequestRepository: dependencies.introductionRequestRepository,
			introductionRepository: dependencies.introductionRepository,
			resolveExternalAttributes: dependencies.resolveExternalAttributes,
		}),
		searchInternalCandidatesByName: createSearchInternalCandidatesByName({
			introductionCandidateRepository:
				dependencies.introductionCandidateRepository,
			introductionRepository: dependencies.introductionRepository,
		}),
		generateMutualIntroDraft: createGenerateMutualIntroDraft({
			introductionRequestRepository: dependencies.introductionRequestRepository,
			introductionCandidateRepository:
				dependencies.introductionCandidateRepository,
			mutualIntroDraftGenerator: dependencies.mutualIntroDraftGenerator,
			agentName: dependencies.agentName,
			resolveExternalAttributes: dependencies.resolveExternalAttributes,
		}),
		sendIntroduction: createSendIntroduction({
			introductionRequestRepository: dependencies.introductionRequestRepository,
			introductionCandidateRepository:
				dependencies.introductionCandidateRepository,
			introductionRepository: dependencies.introductionRepository,
			emailGateway: dependencies.emailGateway,
			notificationGateway: dependencies.notificationGateway,
			whatsAppMessenger: dependencies.whatsAppMessenger,
			logger: dependencies.logger,
		}),
	};
}
