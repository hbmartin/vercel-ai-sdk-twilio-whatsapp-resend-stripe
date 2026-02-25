import "server-only";

import { getDefaultClock } from "@/app/composition/clock";
import { getObservability } from "@/app/composition/observability";
import { createCachedFactory } from "@/app/composition/shared/singleton";
import { myProvider } from "@/modules/ai/config/providers";
import {
	createIntroductionsUseCases,
	type IntroductionsUseCases,
} from "@/modules/introductions";
import { getIntroductionsConfig } from "@/modules/introductions/config";
import { createMutualIntroDraftGenerator } from "@/modules/introductions/infrastructure/ai/mutual-intro-draft-generator";
import { createDemoAdminRecipientRepository } from "@/modules/introductions/infrastructure/mongodb/demo-admin-recipient-repository";
import { createDemoCandidateRepositoryMongodb } from "@/modules/introductions/infrastructure/mongodb/demo-candidate-repository-mongodb";
import { createDemoIntroductionRepositoryMongodb } from "@/modules/introductions/infrastructure/mongodb/demo-introduction-repository-mongodb";
import { createDemoIntroductionRequestRepositoryMongodb } from "@/modules/introductions/infrastructure/mongodb/demo-introduction-request-repository-mongodb";
import { listAllDemoUsers } from "@/modules/introductions/infrastructure/mongodb/demo-user-document";
import { createMongoDbPort } from "@/modules/introductions/infrastructure/mongodb/mongo-db-port";
import {
	createPreviewEmailGateway,
	type PreviewEmailGateway,
} from "@/modules/introductions/infrastructure/preview/preview-email-gateway";
import { getAppUrl } from "@/modules/kernel/config/app-url";
import { getAvatarName } from "@/modules/kernel/config/avatar";
import { getMongoDb } from "@/modules/kernel/infrastructure/mongodb/client";
import { createNotificationGatewayNoop } from "@/modules/notifications/infrastructure/noop/notification-gateway-noop";
import type { User } from "@/modules/users";

export interface DemoIntroductionsBundle {
	useCases: IntroductionsUseCases;
	previewEmailGateway: PreviewEmailGateway;
}

function createDemoIntroductionsWithDefaults(): DemoIntroductionsBundle {
	const observability = getObservability();
	const logger = observability.createLogger("introductions.demo");
	const config = getIntroductionsConfig();
	const db = createMongoDbPort(getMongoDb());
	const clock = getDefaultClock();

	const previewEmailGateway = createPreviewEmailGateway({
		clock,
		logger: observability.createLogger("introductions.demo.email"),
	});

	const useCases = createIntroductionsUseCases({
		introductionRequestRepository:
			createDemoIntroductionRequestRepositoryMongodb({
				db,
				logger: observability.createLogger(
					"introductions.demo.requests.repository",
				),
			}),
		introductionRepository: createDemoIntroductionRepositoryMongodb({
			db,
			logger: observability.createLogger(
				"introductions.demo.introductions.repository",
			),
		}),
		introductionCandidateRepository: createDemoCandidateRepositoryMongodb({
			db,
			logger: observability.createLogger(
				"introductions.demo.candidates.repository",
			),
		}),
		introductionAdminRecipientRepository: createDemoAdminRecipientRepository(),
		mutualIntroDraftGenerator: createMutualIntroDraftGenerator({
			languageModel: myProvider.languageModel("chat-model"),
			logger: observability.createLogger("introductions.demo.draft-generator"),
		}),
		emailGateway: previewEmailGateway,
		notificationGateway: createNotificationGatewayNoop(),
		whatsAppMessenger: undefined,
		logger,
		agentName: getAvatarName(),
		maxOpenRequests: config.maxOpenRequests,
		resolveAdminRequestUrl: (requestId) =>
			`${getAppUrl()}/admin/introductions/requests/${requestId}`,
		resolveExternalAttributes: async () => undefined,
	});

	return { useCases, previewEmailGateway };
}

export const getDemoIntroductionsBundle = createCachedFactory<
	DemoIntroductionsBundle,
	Record<string, never>
>(createDemoIntroductionsWithDefaults);

export function getDemoUsers(): Promise<User[]> {
	const db = createMongoDbPort(getMongoDb());
	return listAllDemoUsers(db);
}
