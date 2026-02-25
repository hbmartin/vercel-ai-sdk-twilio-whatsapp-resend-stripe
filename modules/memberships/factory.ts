import type { EmailGateway } from "@/modules/email";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type { UserId } from "@/modules/kernel/domain";
import type { LoggerFactory } from "@/modules/kernel/observability";
import type { UserRepository } from "@/modules/users";
import type { InviteRepository } from "./application/ports/invite-repository";
import type { MembershipMessenger } from "./application/ports/membership-messenger";
import type { MembershipTransactionRunner } from "./application/ports/membership-transaction-runner";
import type { StripeGateway } from "./application/ports/stripe-gateway";
import type { SubscriptionRepository } from "./application/ports/subscription-repository";
import { createCreateCheckoutSession } from "./application/use-cases/create-checkout-session";
import { createCreateInvite } from "./application/use-cases/create-invite";
import { createExpireCheckoutSessionInvite } from "./application/use-cases/expire-checkout-session-invite";
import { createGetPaymentLink } from "./application/use-cases/get-payment-link";
import { createGetWelcomePageData } from "./application/use-cases/get-welcome-page-data";
import { createListInvites } from "./application/use-cases/list-invites";
import { createListSubscriptions } from "./application/use-cases/list-subscriptions";
import { createProcessCheckoutCompleted } from "./application/use-cases/process-checkout-completed";
import { createRevokeInvite } from "./application/use-cases/revoke-invite";
import { createSendPaymentLinkWhatsApp } from "./application/use-cases/send-payment-link-whatsapp";
import { createSyncSubscriptionStatus } from "./application/use-cases/sync-subscription-status";
import { createValidateInvite } from "./application/use-cases/validate-invite";
import type { MembershipConfig } from "./config/server";

export type { NotifyExternalInviteStatus } from "./domain";

import type {
	MembershipTier,
	MembershipTierId,
	NotifyExternalInviteStatus,
} from "./domain";

export type NotifyExternalPostPaymentStatus = (params: {
	userId: UserId;
}) => Promise<void>;

export interface MembershipUseCases {
	validateInvite: ReturnType<typeof createValidateInvite>;
	createCheckoutSession: ReturnType<typeof createCreateCheckoutSession>;
	processCheckoutCompleted: ReturnType<typeof createProcessCheckoutCompleted>;
	expireCheckoutSessionInvite: ReturnType<
		typeof createExpireCheckoutSessionInvite
	>;
	syncSubscriptionStatus: ReturnType<typeof createSyncSubscriptionStatus>;
	getWelcomePageData: ReturnType<typeof createGetWelcomePageData>;
	createInvite: ReturnType<typeof createCreateInvite>;
	listInvites: ReturnType<typeof createListInvites>;
	revokeInvite: ReturnType<typeof createRevokeInvite>;
	listSubscriptions: ReturnType<typeof createListSubscriptions>;
	sendPaymentLink: ReturnType<typeof createSendPaymentLinkWhatsApp>;
	getPaymentLink: ReturnType<typeof createGetPaymentLink>;
}

export interface MembershipUseCaseDependencies {
	inviteRepository: InviteRepository;
	subscriptionRepository: SubscriptionRepository;
	stripeGateway: StripeGateway;
	userRepository: UserRepository;
	emailGateway: EmailGateway;
	transactionRunner: MembershipTransactionRunner;
	whatsappMessenger: MembershipMessenger;
	clock: Clock;
	idGenerator: IdGenerator;
	membershipConfig: MembershipConfig;
	getAvailableTiers: () => Promise<MembershipTier[]>;
	getTierById: (tierId: MembershipTierId) => Promise<MembershipTier | null>;
	baseUrl: string;
	avatarName: string;
	brandImageUrl?: string | undefined;
	brandHomepageUrl?: string | undefined;
	brandName?: string | undefined;
	notifyExternalInviteStatus?: NotifyExternalInviteStatus;
	notifyExternalPostPaymentStatus?: NotifyExternalPostPaymentStatus;
	createLogger: LoggerFactory;
}

export function createMembershipUseCases(
	dependencies: MembershipUseCaseDependencies,
): MembershipUseCases {
	const {
		inviteRepository,
		subscriptionRepository,
		stripeGateway,
		userRepository,
		emailGateway,
		transactionRunner,
		clock,
		membershipConfig,
		getAvailableTiers,
		getTierById,
		baseUrl,
		avatarName,
		brandImageUrl,
		brandHomepageUrl,
		brandName,
		createLogger: createModuleLogger,
	} = dependencies;

	const syncSubscriptionStatus = createSyncSubscriptionStatus({
		subscriptionRepository,
		stripeGateway,
		logger: createModuleLogger("memberships.sync_subscription"),
	});

	const processCheckoutCompleted = createProcessCheckoutCompleted({
		stripeGateway,
		transactionRunner,
		emailGateway,
		sendCheckoutReceipt: membershipConfig.sendCheckoutReceipt,
		whatsappMessenger: dependencies.whatsappMessenger,
		clock,
		idGenerator: dependencies.idGenerator,
		getTierById,
		whatsappRedirectUrl: membershipConfig.whatsappRedirectUrl,
		whatsappQrCodeUrl: membershipConfig.whatsappQrCodeUrl,
		notifyExternalPostPaymentStatus:
			dependencies.notifyExternalPostPaymentStatus,
		brandImageUrl,
		brandHomepageUrl,
		logger: createModuleLogger("memberships.process_checkout"),
	});

	const sendPaymentLink = createSendPaymentLinkWhatsApp({
		inviteRepository,
		userRepository,
		messenger: dependencies.whatsappMessenger,
		clock,
		baseUrl,
		brandName,
		trialDays: membershipConfig.trialDays,
		checkoutSessionExpiryHours: membershipConfig.checkoutSessionExpiryHours,
		stripeGateway,
		logger: createModuleLogger("memberships.send_payment_link_whatsapp"),
	});

	const getPaymentLink = createGetPaymentLink({
		inviteRepository,
		userRepository,
		clock,
		baseUrl,
		stripeGateway,
		logger: createModuleLogger("memberships.get_payment_link"),
	});

	return {
		validateInvite: createValidateInvite({
			inviteRepository,
			subscriptionRepository,
			userRepository,
			clock,
			getAvailableTiers,
			logger: createModuleLogger("memberships.validate_invite"),
		}),
		createCheckoutSession: createCreateCheckoutSession({
			inviteRepository,
			stripeGateway,
			subscriptionRepository,
			clock,
			getTierById,
			baseUrl,
			checkoutSessionExpiresInHours:
				membershipConfig.checkoutSessionExpiryHours,
			logger: createModuleLogger("memberships.create_checkout_session"),
		}),
		processCheckoutCompleted,
		expireCheckoutSessionInvite: createExpireCheckoutSessionInvite({
			inviteRepository,
			userRepository,
			transactionRunner,
			clock,
			logger: createModuleLogger("memberships.expire_checkout_session_invite"),
		}),
		syncSubscriptionStatus,
		getWelcomePageData: createGetWelcomePageData({
			stripeGateway,
			subscriptionRepository,
			userRepository,
			processCheckoutCompleted,
			syncSubscriptionStatus,
			clock,
			getTierById,
			whatsappQrCodeUrl: membershipConfig.whatsappCheckoutQrCodeUrl,
			whatsappRedirectUrl: membershipConfig.whatsappCheckoutRedirectUrl,
			logger: createModuleLogger("memberships.get_welcome_page_data"),
		}),
		createInvite: createCreateInvite({
			inviteRepository,
			subscriptionRepository,
			userRepository,
			clock,
			inviteExpiryDays: membershipConfig.inviteExpiryDays,
			emailGateway,
			whatsappRedirectUrl: membershipConfig.whatsappRedirectUrl,
			whatsappQrCodeUrl: membershipConfig.whatsappQrCodeUrl ?? undefined,
			avatarName,
			brandImageUrl,
			brandHomepageUrl,
			brandName,
			notifyExternalInviteStatus: dependencies.notifyExternalInviteStatus,
			logger: createModuleLogger("memberships.create_invite"),
		}),
		listInvites: createListInvites({
			inviteRepository,
			logger: createModuleLogger("memberships.list_invites"),
		}),
		revokeInvite: createRevokeInvite({
			inviteRepository,
			userRepository,
			clock,
			logger: createModuleLogger("memberships.revoke_invite"),
		}),
		listSubscriptions: createListSubscriptions({
			subscriptionRepository,
			logger: createModuleLogger("memberships.list_subscriptions"),
		}),
		sendPaymentLink,
		getPaymentLink,
	};
}
