import "server-only";

import { getDefaultClock } from "@/app/composition/clock";
import { getEmailGateway } from "@/app/composition/email";
import { getExternalUserUseCases } from "@/app/composition/external-users";
import { getNotificationGateway } from "@/app/composition/notifications";
import { getObservability } from "@/app/composition/observability";
import { createCachedFactory } from "@/app/composition/shared/singleton";
import { myProvider } from "@/modules/ai/config/providers";
import {
	createIntroductionsUseCases,
	type IntroductionsUseCaseDependencies,
	type IntroductionsUseCases,
} from "@/modules/introductions";
import { getIntroductionsConfig } from "@/modules/introductions/config";
import { createMutualIntroDraftGenerator } from "@/modules/introductions/infrastructure/ai/mutual-intro-draft-generator";
import { createIntroductionAdminRecipientRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/introduction-admin-recipient-repository-drizzle";
import { createIntroductionCandidateRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/introduction-candidate-repository-drizzle";
import { createIntroductionRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/introduction-repository-drizzle";
import { createIntroductionRequestRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/introduction-request-repository-drizzle";
import { getAppUrl } from "@/modules/kernel/config/app-url";
import { getAvatarName } from "@/modules/kernel/config/avatar";
import type { NotificationGateway } from "@/modules/notifications";
import type { WhatsAppMessenger } from "@/modules/whatsapp";
import { createWhatsAppMessenger } from "@/modules/whatsapp/infrastructure/twilio/whatsapp-messenger";

export interface IntroductionsUseCaseOverrides {
	emailGateway?: IntroductionsUseCaseDependencies["emailGateway"];
	notificationGateway?: NotificationGateway;
	whatsAppMessenger?: WhatsAppMessenger | undefined;
	maxOpenRequests?: number;
}

function createIntroductionsUseCasesWithDefaults(
	overrides: IntroductionsUseCaseOverrides = {},
): IntroductionsUseCases {
	const observability = getObservability();
	const logger = observability.createLogger("introductions");
	const config = getIntroductionsConfig();
	const externalUserUseCases = getExternalUserUseCases();
	const clock = getDefaultClock();

	return createIntroductionsUseCases({
		introductionRequestRepository: createIntroductionRequestRepositoryDrizzle({
			logger: observability.createLogger("introductions.requests.repository"),
		}),
		introductionRepository: createIntroductionRepositoryDrizzle({
			logger: observability.createLogger("introductions.repository"),
		}),
		introductionCandidateRepository:
			createIntroductionCandidateRepositoryDrizzle({
				logger: observability.createLogger(
					"introductions.candidates.repository",
				),
			}),
		introductionAdminRecipientRepository:
			createIntroductionAdminRecipientRepositoryDrizzle({
				logger: observability.createLogger(
					"introductions.admin-recipients.repository",
				),
			}),
		mutualIntroDraftGenerator: createMutualIntroDraftGenerator({
			languageModel: myProvider.languageModel("chat-model"),
			logger: observability.createLogger("introductions.draft-generator"),
		}),
		emailGateway: overrides.emailGateway ?? getEmailGateway(),
		notificationGateway:
			overrides.notificationGateway ?? getNotificationGateway(),
		whatsAppMessenger:
			overrides.whatsAppMessenger ?? createWhatsAppMessenger({ clock }),
		logger,
		agentName: getAvatarName(),
		maxOpenRequests: overrides.maxOpenRequests ?? config.maxOpenRequests,
		resolveAdminRequestUrl: (requestId) =>
			`${getAppUrl()}/admin/introductions/requests/${requestId}`,
		resolveExternalAttributes: async (user) => {
			if (user.kind !== "external") {
				return undefined;
			}
			try {
				const enriched = await externalUserUseCases.getEnrichedProfile({
					externalRef: user.externalRef,
				});
				return enriched ?? undefined;
			} catch (error) {
				logger.warn({
					event: "introductions.resolve_external_attributes_failed",
					error: error instanceof Error ? error.message : String(error),
					details: { userId: user.id },
				});
				return undefined;
			}
		},
	});
}

export const getIntroductionsUseCases = createCachedFactory<
	IntroductionsUseCases,
	IntroductionsUseCaseOverrides
>(createIntroductionsUseCasesWithDefaults);
