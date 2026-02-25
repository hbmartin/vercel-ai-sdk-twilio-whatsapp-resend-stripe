import "server-only";

import { brandHomepageUrl, brandName } from "@/modules/branding";
import type { EmailGateway } from "@/modules/email";
import { getBrandImageUrl } from "@/modules/email/config/server";
import { createEmailGatewayNoop } from "@/modules/email/infrastructure/noop/email-gateway-noop";
import { getAttioListAuthorityConfig } from "@/modules/external-users/config";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import { getAppUrl } from "@/modules/kernel/config/app-url";
import { getAvatarName } from "@/modules/kernel/config/avatar";
import { ConfigurationError } from "@/modules/kernel/domain";
import { db } from "@/modules/kernel/infrastructure/db";
import { createDefaultIdGenerator } from "@/modules/kernel/infrastructure/default-ports";
import type { LoggerFactory } from "@/modules/kernel/observability";
import type { MembershipTier, MembershipTierId } from "@/modules/memberships";
import {
	createMembershipUseCases,
	type InviteRepository,
	type MembershipMessenger,
	type MembershipTransactionRunner,
	type MembershipUseCaseDependencies,
	type MembershipUseCases,
	type NotifyExternalInviteStatus,
	type NotifyExternalPostPaymentStatus,
	type StripeEventRepository,
	type StripeGateway,
	type SubscriptionRepository,
} from "@/modules/memberships";
import {
	getMembershipConfig,
	getStripeConfigOrThrow,
	isMembershipConfigured,
	isStripeConfigured,
	type MembershipConfig,
	type StripeConfig,
} from "@/modules/memberships/config/server";
import {
	getAvailableTiers,
	getTierById,
} from "@/modules/memberships/config/tiers";
import { createInviteRepository } from "@/modules/memberships/infrastructure/drizzle/invite-repository-drizzle";
import { createStripeEventRepository } from "@/modules/memberships/infrastructure/drizzle/stripe-event-repository-drizzle";
import { createSubscriptionRepository } from "@/modules/memberships/infrastructure/drizzle/subscription-repository-drizzle";
import { createStripeGateway } from "@/modules/memberships/infrastructure/stripe/stripe-gateway-adapter";
import { createMembershipTransactionRunner } from "@/modules/memberships/infrastructure/transaction/membership-transaction-runner";
import type { UserRepository } from "@/modules/users";
import { createUserRepository } from "@/modules/users/infrastructure/drizzle/user-repository-drizzle";
import { toWhatsAppNumber, type WhatsAppMessenger } from "@/modules/whatsapp";
import { createWhatsAppMessenger } from "@/modules/whatsapp/infrastructure/twilio/whatsapp-messenger";
import { getDefaultClock } from "./clock";
import { getEmailActionDeps } from "./email";
import { getExternalUserUseCases } from "./external-users";
import { getObservability } from "./observability";
import { createCachedFactory } from "./shared/singleton";

export interface MembershipUseCaseOverrides {
	inviteRepository?: InviteRepository;
	subscriptionRepository?: SubscriptionRepository;
	stripeGateway?: StripeGateway;
	userRepository?: UserRepository;
	emailGateway?: EmailGateway;
	transactionRunner?: MembershipTransactionRunner;
	whatsappMessenger?: WhatsAppMessenger;
	clock?: Clock;
	idGenerator?: IdGenerator;
	membershipConfig?: MembershipConfig;
	getAvailableTiers?: () => Promise<MembershipTier[]>;
	getTierById?: (tierId: MembershipTierId) => Promise<MembershipTier | null>;
	baseUrl?: string;
	avatarName?: string | undefined;
	brandImageUrl?: string | undefined;
	brandHomepageUrl?: string | undefined;
	brandName?: string | undefined;
	notifyExternalInviteStatus?: NotifyExternalInviteStatus;
	notifyExternalPostPaymentStatus?: NotifyExternalPostPaymentStatus;
	stripeConfig?: StripeConfig | null | undefined;
}

interface MembershipBaseDefaults {
	membershipConfig: MembershipConfig;
	baseUrl: string;
	brandName: string;
	stripeConfig: StripeConfig;
}

function resolveMembershipBaseDefaults(
	overrides: MembershipUseCaseOverrides,
): MembershipBaseDefaults {
	return {
		membershipConfig: overrides.membershipConfig ?? getMembershipConfig(),
		baseUrl: overrides.baseUrl ?? getAppUrl(),
		brandName: overrides.brandName ?? brandName ?? "App",
		stripeConfig: overrides.stripeConfig ?? getStripeConfigOrThrow(),
	};
}

function resolveMembershipRepositories(
	overrides: MembershipUseCaseOverrides,
	createLogger: LoggerFactory,
): Pick<
	MembershipUseCaseDependencies,
	"inviteRepository" | "subscriptionRepository" | "userRepository"
> {
	return {
		inviteRepository:
			overrides.inviteRepository ??
			createInviteRepository({
				logger: createLogger("memberships.invite.repository"),
			}),
		subscriptionRepository:
			overrides.subscriptionRepository ??
			createSubscriptionRepository({
				logger: createLogger("memberships.subscription_repository"),
			}),
		userRepository:
			overrides.userRepository ??
			createUserRepository({
				logger: createLogger("users.repository"),
			}),
	};
}

function resolveEmailGatewayWithFallback(
	createLogger: LoggerFactory,
): EmailGateway {
	try {
		return getEmailActionDeps().emailGateway;
	} catch (error) {
		const logger = createLogger("memberships.composition");
		logger.warn({
			event: "memberships.composition.email_unavailable",
			error: error instanceof Error ? error.message : String(error),
			details: { fallback: "noop" },
		});
		return createEmailGatewayNoop();
	}
}

function resolveMembershipGateways(
	overrides: MembershipUseCaseOverrides,
	defaults: MembershipBaseDefaults,
	createLogger: LoggerFactory,
): Pick<MembershipUseCaseDependencies, "stripeGateway" | "emailGateway"> {
	return {
		stripeGateway:
			overrides.stripeGateway ??
			createStripeGateway({
				config: defaults.stripeConfig,
				brandName: defaults.brandName,
				logger: createLogger("memberships.stripe_gateway"),
			}),
		emailGateway:
			overrides.emailGateway ?? resolveEmailGatewayWithFallback(createLogger),
	};
}

function resolveMembershipTransactionRunner(
	overrides: MembershipUseCaseOverrides,
	createLogger: LoggerFactory,
): Pick<MembershipUseCaseDependencies, "transactionRunner"> {
	return {
		transactionRunner:
			overrides.transactionRunner ??
			createMembershipTransactionRunner({
				db,
				createInviteRepository: (params) =>
					createInviteRepository({
						...params,
						logger: createLogger("memberships.invite.repository"),
					}),
				createSubscriptionRepository: (params) =>
					createSubscriptionRepository({
						...params,
						logger: createLogger("memberships.subscription_repository"),
					}),
				createUserRepository: (params) =>
					createUserRepository({
						...params,
						logger: createLogger("users.repository"),
					}),
			}),
	};
}

function resolveMembershipTiering(
	overrides: MembershipUseCaseOverrides,
): Pick<MembershipUseCaseDependencies, "getAvailableTiers" | "getTierById"> {
	return {
		getAvailableTiers: overrides.getAvailableTiers ?? getAvailableTiers,
		getTierById: overrides.getTierById ?? getTierById,
	};
}

function resolveMembershipBranding(
	overrides: MembershipUseCaseOverrides,
	defaults: MembershipBaseDefaults,
): Pick<
	MembershipUseCaseDependencies,
	"avatarName" | "brandImageUrl" | "brandHomepageUrl" | "brandName"
> {
	return {
		avatarName: overrides.avatarName ?? getAvatarName(),
		brandImageUrl: overrides.brandImageUrl ?? getBrandImageUrl(),
		brandHomepageUrl: overrides.brandHomepageUrl ?? brandHomepageUrl,
		brandName: defaults.brandName,
	};
}

function adaptWhatsAppMessengerForMemberships(
	whatsappMessenger: WhatsAppMessenger,
): MembershipMessenger {
	return {
		sendMessage: async (params) => {
			await whatsappMessenger.sendMessageWithRetry({
				to: toWhatsAppNumber(params.to),
				response: params.response,
			});
		},
		getErrorMetadata: (error) => whatsappMessenger.getErrorMetadata(error),
	};
}

function resolvePostPaymentAttioListConfig() {
	const listConfig = getAttioListAuthorityConfig();
	if (!listConfig?.postPaymentStatusId) {
		return undefined;
	}

	return {
		...listConfig,
		inviteStatusId: listConfig.postPaymentStatusId,
	};
}

function resolveExternalStatusNotifiers(params: {
	overrides: MembershipUseCaseOverrides;
	membershipRepositories: Pick<MembershipUseCaseDependencies, "userRepository">;
	checkoutLogger: ReturnType<LoggerFactory>;
}): Pick<
	MembershipUseCaseDependencies,
	"notifyExternalInviteStatus" | "notifyExternalPostPaymentStatus"
> {
	const { overrides, membershipRepositories, checkoutLogger } = params;
	const postPaymentListConfig = resolvePostPaymentAttioListConfig();
	let externalUserUseCases:
		| ReturnType<typeof getExternalUserUseCases>
		| undefined;
	let postPaymentExternalUserUseCases:
		| ReturnType<typeof getExternalUserUseCases>
		| undefined;

	return {
		notifyExternalInviteStatus:
			overrides.notifyExternalInviteStatus ??
			(async (notifyParams) => {
				externalUserUseCases ??= getExternalUserUseCases();
				return await externalUserUseCases.updateExternalInviteStatus(
					notifyParams,
				);
			}),
		notifyExternalPostPaymentStatus:
			overrides.notifyExternalPostPaymentStatus ??
			(async ({ userId }) => {
				if (!postPaymentListConfig) {
					return;
				}

				const user =
					await membershipRepositories.userRepository.getById(userId);
				if (!user || user.kind !== "external") {
					return;
				}

				postPaymentExternalUserUseCases ??= getExternalUserUseCases({
					attioListAuthorityConfig: postPaymentListConfig,
				});
				const outcome =
					await postPaymentExternalUserUseCases.updateExternalInviteStatus({
						externalRef: user.externalRef,
						externalSource: user.externalSource,
					});
				if (outcome.outcome === "failed") {
					checkoutLogger.warn({
						event: "memberships.process_checkout.external_status_update_failed",
						error: outcome.error,
						details: {
							userId,
							outcome: outcome.outcome,
						},
					});
					return;
				}

				checkoutLogger.info({
					event: "memberships.process_checkout.external_status_update_outcome",
					details:
						outcome.outcome === "skipped"
							? {
									userId,
									outcome: outcome.outcome,
									reason: outcome.reason,
								}
							: {
									userId,
									outcome: outcome.outcome,
								},
				});
			}),
	};
}

function createMembershipUseCasesWithDefaults(
	overrides: MembershipUseCaseOverrides = {},
): MembershipUseCases {
	const observability = getObservability();
	const defaults = resolveMembershipBaseDefaults(overrides);
	const membershipRepositories = resolveMembershipRepositories(
		overrides,
		observability.createLogger,
	);
	const checkoutLogger = observability.createLogger(
		"memberships.process_checkout",
	);
	const clock = overrides.clock ?? getDefaultClock();
	const whatsappMessenger = adaptWhatsAppMessengerForMemberships(
		overrides.whatsappMessenger ?? createWhatsAppMessenger({ clock }),
	);

	const dependencies: MembershipUseCaseDependencies = {
		...membershipRepositories,
		...resolveMembershipGateways(
			overrides,
			defaults,
			observability.createLogger,
		),
		...resolveMembershipTransactionRunner(
			overrides,
			observability.createLogger,
		),
		clock,
		idGenerator: overrides.idGenerator ?? createDefaultIdGenerator(),
		...resolveMembershipTiering(overrides),
		...resolveMembershipBranding(overrides, defaults),
		membershipConfig: defaults.membershipConfig,
		baseUrl: defaults.baseUrl,
		whatsappMessenger,
		...resolveExternalStatusNotifiers({
			overrides,
			membershipRepositories,
			checkoutLogger,
		}),
		createLogger: observability.createLogger,
	};

	return createMembershipUseCases(dependencies);
}

const getMembershipUseCases = createCachedFactory<
	MembershipUseCases,
	MembershipUseCaseOverrides
>(createMembershipUseCasesWithDefaults);

export function getMembershipUseCasesIfConfigured(
	overrides?: MembershipUseCaseOverrides,
): MembershipUseCases | null {
	if (!isMembershipConfigured()) {
		return null;
	}

	return getMembershipUseCases(overrides);
}

export function requireMembershipUseCases(
	overrides?: MembershipUseCaseOverrides,
): MembershipUseCases {
	if (!isStripeConfigured()) {
		throw new ConfigurationError("Stripe not configured", {
			missingEnvVars: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"],
		});
	}

	return getMembershipUseCases(overrides);
}

export interface MembershipRepositories {
	inviteRepository: InviteRepository;
	subscriptionRepository: SubscriptionRepository;
	stripeEventRepository: StripeEventRepository;
}

export interface MembershipRepositoryOverrides {
	inviteRepository?: InviteRepository;
	subscriptionRepository?: SubscriptionRepository;
	stripeEventRepository?: StripeEventRepository;
}

export function createMembershipRepositories(
	overrides: MembershipRepositoryOverrides = {},
): MembershipRepositories {
	const observability = getObservability();

	return {
		inviteRepository:
			overrides.inviteRepository ??
			createInviteRepository({
				logger: observability.createLogger("memberships.invite.repository"),
			}),
		subscriptionRepository:
			overrides.subscriptionRepository ??
			createSubscriptionRepository({
				logger: observability.createLogger(
					"memberships.subscription_repository",
				),
			}),
		stripeEventRepository:
			overrides.stripeEventRepository ??
			createStripeEventRepository({
				logger: observability.createLogger(
					"memberships.stripe_event_repository",
				),
			}),
	};
}

export interface StripeGatewayOverrides {
	stripeGateway?: StripeGateway;
	stripeConfig?: StripeConfig;
	brandName?: string;
}

function createStripeGatewayWithDefaults(
	overrides: StripeGatewayOverrides = {},
): StripeGateway {
	const observability = getObservability();

	if (overrides.stripeGateway) {
		return overrides.stripeGateway;
	}

	const config = overrides.stripeConfig ?? getStripeConfigOrThrow();
	return createStripeGateway({
		config,
		brandName: overrides.brandName ?? brandName ?? "App",
		logger: observability.createLogger("memberships.stripe_gateway"),
	});
}

export const getStripeGateway = createCachedFactory<
	StripeGateway,
	StripeGatewayOverrides
>(createStripeGatewayWithDefaults);
