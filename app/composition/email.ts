import "server-only";

import type { EmailGateway } from "@/modules/email";
import type { EmailStatusRepository } from "@/modules/email/application/ports/email-status-repository";
import {
	createGetEmailStatusSummaryUseCase,
	createListRecentEmailStatusesUseCase,
} from "@/modules/email/application/use-cases";
import {
	getResendConfig,
	getResendWebhookSecret,
	type ResendConfig,
} from "@/modules/email/config";
import { createEmailStatusRepositoryDrizzle } from "@/modules/email/infrastructure/drizzle/email-status-repository-drizzle";
import { createEmailGatewayNoop } from "@/modules/email/infrastructure/noop/email-gateway-noop";
import { createEmailGatewayResend } from "@/modules/email/infrastructure/resend/email-gateway-resend";
import { createResendWebhookHandler } from "@/modules/email/transport/http/resend-webhook-handler";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { Logger } from "@/modules/kernel/observability";
import { getDefaultClock } from "./clock";
import { getObservability } from "./observability";
import { createCachedFactory } from "./shared/singleton";

export interface EmailGatewayOverrides {
	emailGateway?: EmailGateway;
	emailStatusRepository?: EmailStatusRepository;
	clock?: Clock;
	resendConfig?: ResendConfig | null | undefined;
}

function createEmailGatewayWithDefaults(
	overrides: EmailGatewayOverrides = {},
): EmailGateway {
	const logger = getObservability().createLogger("composition.email");

	if (overrides.emailGateway) {
		return overrides.emailGateway;
	}

	const resendConfig = overrides.resendConfig ?? getResendConfig();

	if (resendConfig) {
		return createEmailGatewayResend(resendConfig, {
			emailStatusRepository:
				overrides.emailStatusRepository ?? createEmailStatusRepositoryDrizzle(),
			clock: overrides.clock ?? getDefaultClock(),
		});
	}

	logger.warn({
		event: "email.gateway.noop_fallback",
		details: {
			reason: "RESEND_API_KEY or RESEND_EMAIL_FROM not configured",
			impact: "Email sending is disabled; all send attempts will be rejected",
		},
	});

	return createEmailGatewayNoop();
}

export const getEmailGateway = createCachedFactory<
	EmailGateway,
	EmailGatewayOverrides
>(createEmailGatewayWithDefaults);

export interface EmailActionDeps {
	emailGateway: EmailGateway;
	clock: Clock;
}

export interface EmailActionDepsOverrides extends EmailGatewayOverrides {}

function resolveEmailGateway(
	overrides: EmailActionDepsOverrides,
): EmailGateway {
	if (
		overrides.emailGateway !== undefined ||
		overrides.resendConfig !== undefined ||
		overrides.emailStatusRepository !== undefined ||
		overrides.clock !== undefined
	) {
		return getEmailGateway(overrides);
	}

	return getEmailGateway();
}

function createEmailActionDepsWithDefaults(
	overrides: EmailActionDepsOverrides = {},
): EmailActionDeps {
	return {
		emailGateway: resolveEmailGateway(overrides),
		clock: overrides.clock ?? getDefaultClock(),
	};
}

export const getEmailActionDeps = createCachedFactory<
	EmailActionDeps,
	EmailActionDepsOverrides
>(createEmailActionDepsWithDefaults);

export interface EmailStatusUseCases {
	listRecentEmailStatuses: ReturnType<
		typeof createListRecentEmailStatusesUseCase
	>;
	getEmailStatusSummary: ReturnType<typeof createGetEmailStatusSummaryUseCase>;
}

export interface EmailStatusUseCasesOverrides {
	emailStatusRepository?: EmailStatusRepository;
	clock?: Clock;
}

function createEmailStatusUseCasesWithDefaults(
	overrides: EmailStatusUseCasesOverrides = {},
): EmailStatusUseCases {
	const emailStatusRepository =
		overrides.emailStatusRepository ?? createEmailStatusRepositoryDrizzle();
	const clock = overrides.clock ?? getDefaultClock();

	return {
		listRecentEmailStatuses: createListRecentEmailStatusesUseCase({
			emailStatusRepository,
		}),
		getEmailStatusSummary: createGetEmailStatusSummaryUseCase({
			emailStatusRepository,
			clock,
		}),
	};
}

export const getEmailStatusUseCases = createCachedFactory<
	EmailStatusUseCases,
	EmailStatusUseCasesOverrides
>(createEmailStatusUseCasesWithDefaults);

export interface ResendWebhookHandlerOverrides {
	emailStatusRepository?: EmailStatusRepository;
	webhookSecret?: string | undefined;
	logger?: Logger;
}

function createResendWebhookHandlerWithDefaults(
	overrides: ResendWebhookHandlerOverrides = {},
) {
	return createResendWebhookHandler({
		emailStatusRepository:
			overrides.emailStatusRepository ?? createEmailStatusRepositoryDrizzle(),
		webhookSecret: overrides.webhookSecret ?? getResendWebhookSecret(),
		logger:
			overrides.logger ??
			getObservability().createLogger("composition.email.resend_webhook"),
	});
}

export const getResendWebhookHandler = createCachedFactory<
	ReturnType<typeof createResendWebhookHandler>,
	ResendWebhookHandlerOverrides
>(createResendWebhookHandlerWithDefaults);
