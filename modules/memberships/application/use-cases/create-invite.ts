import type { EmailGateway } from "@/modules/email";
import { InviteEmailTemplate } from "@/modules/email";
import type { NormalizedEmail } from "@/modules/kernel";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type {
	E164PhoneNumber,
	UserId,
	UserName,
} from "@/modules/kernel/domain";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	ExternalRef,
	ExternalServiceId,
	UserRepository,
} from "@/modules/users";
import { isDuplicateUserError } from "@/modules/users";
import type {
	MembershipInviteWithToken,
	NotifyExternalInviteStatus,
	StripeCustomerId,
} from "../../domain";
import { UserAlreadyExistsError } from "../../domain";
import type { InviteRepository } from "../ports/invite-repository";
import type { SubscriptionRepository } from "../ports/subscription-repository";

const DAYS_TO_MS = 24 * 60 * 60 * 1000;
const EXTERNAL_STATUS_UPDATE_WARNING_MESSAGE =
	"Invite created, but external status sync failed.";

export namespace CreateInvite {
	export interface Warning {
		code: "external_status_update_failed";
		message: string;
	}

	export interface Params {
		email: NormalizedEmail;
		name: UserName;
		phone: E164PhoneNumber;
		externalRef: ExternalRef;
		externalSource: ExternalServiceId;
		createdBy?: UserId | undefined;
		trialDaysOverride?: number | undefined;
	}

	export interface Result {
		invite: MembershipInviteWithToken;
		warning?: Warning;
	}
}

export interface CreateInviteDependencies {
	inviteRepository: InviteRepository;
	subscriptionRepository?: SubscriptionRepository | undefined;
	userRepository: UserRepository;
	clock: Clock;
	inviteExpiryDays: number;
	emailGateway: EmailGateway;
	whatsappRedirectUrl: string;
	whatsappQrCodeUrl?: string | undefined;
	avatarName: string;
	brandImageUrl?: string | undefined;
	brandHomepageUrl?: string | undefined;
	brandName?: string | undefined;
	notifyExternalInviteStatus?: NotifyExternalInviteStatus | undefined;
	logger?: Logger | undefined;
}

function hasMismatchedExternalIdentity(params: {
	existingUser: Extract<
		Awaited<ReturnType<UserRepository["getByEmail"]>>,
		{ kind: "external" }
	>;
	createParams: CreateInvite.Params;
}): boolean {
	return (
		params.existingUser.externalRef !== params.createParams.externalRef ||
		params.existingUser.externalSource !== params.createParams.externalSource
	);
}

async function markExistingExternalUserPrePayment(params: {
	userRepository: UserRepository;
	existingUser: Extract<
		Awaited<ReturnType<UserRepository["getByEmail"]>>,
		{ kind: "external" }
	>;
	createParams: CreateInvite.Params;
	now: Date;
}): Promise<void> {
	await params.userRepository.update({
		id: params.existingUser.id,
		name:
			params.existingUser.name !== params.createParams.name
				? params.createParams.name
				: undefined,
		email:
			params.existingUser.email !== params.createParams.email
				? params.createParams.email
				: undefined,
		phone:
			params.existingUser.phone !== params.createParams.phone
				? params.createParams.phone
				: undefined,
		status: "pre_payment",
		lastExternalVerificationAt: params.now,
	});
}

async function resolveOrCreateExternalUserId(params: {
	dependencies: CreateInviteDependencies;
	createParams: CreateInvite.Params;
	now: Date;
}): Promise<UserId> {
	const existingByEmail = await params.dependencies.userRepository.getByEmail(
		params.createParams.email,
	);

	if (existingByEmail) {
		if (existingByEmail.kind !== "external") {
			throw new UserAlreadyExistsError(params.createParams.email);
		}

		if (
			hasMismatchedExternalIdentity({
				existingUser: existingByEmail,
				createParams: params.createParams,
			})
		) {
			throw new UserAlreadyExistsError(params.createParams.email);
		}

		await markExistingExternalUserPrePayment({
			userRepository: params.dependencies.userRepository,
			existingUser: existingByEmail,
			createParams: params.createParams,
			now: params.now,
		});

		return existingByEmail.id;
	}

	const existingByPhone = await params.dependencies.userRepository.getByPhone(
		params.createParams.phone,
	);
	if (existingByPhone) {
		throw new UserAlreadyExistsError(params.createParams.email);
	}

	let createdUser: Awaited<ReturnType<UserRepository["create"]>>;
	try {
		createdUser = await params.dependencies.userRepository.create({
			kind: "external",
			email: params.createParams.email,
			name: params.createParams.name,
			phone: params.createParams.phone,
			externalRef: params.createParams.externalRef,
			externalSource: params.createParams.externalSource,
			lastExternalVerificationAt: params.now,
			status: "pre_payment",
		});
	} catch (error) {
		if (isDuplicateUserError(error)) {
			// biome-ignore lint/nursery/useErrorCause: UserAlreadyExistsError constructor accepts email only
			throw new UserAlreadyExistsError(params.createParams.email);
		}
		throw error;
	}

	return createdUser.id;
}

async function sendInviteEmail(params: {
	emailGateway: EmailGateway;
	invite: MembershipInviteWithToken;
	expiresAt: Date;
	whatsappRedirectUrl: string;
	whatsappQrCodeUrl?: string | undefined;
	avatarName: string;
	brandImageUrl?: string | undefined;
	brandHomepageUrl?: string | undefined;
	brandName?: string | undefined;
	logger: Logger;
}): Promise<boolean> {
	const whatsappUrl = params.whatsappRedirectUrl;

	try {
		await params.emailGateway.sendEmail({
			to: params.invite.email,
			subject: `You're in — Welcome to ${params.brandName ?? "our exclusive network"}`,
			react: InviteEmailTemplate({
				recipientName: params.invite.name,
				whatsappUrl,
				expiresAt: params.expiresAt,
				whatsappQrCodeUrl: params.whatsappQrCodeUrl,
				avatarName: params.avatarName,
				brandImageUrl: params.brandImageUrl,
				brandHomepageUrl: params.brandHomepageUrl,
				brandName: params.brandName,
			}),
		});
		params.logger.info({
			event: "memberships.create_invite.email_sent",
			details: { inviteId: params.invite.id },
		});
		return true;
	} catch (error) {
		params.logger.error({
			event: "memberships.create_invite.email_failed",
			details: {
				inviteId: params.invite.id,
				error: error instanceof Error ? error.message : String(error),
			},
		});
		return false;
	}
}

async function syncExternalInviteStatus(params: {
	dependencies: CreateInviteDependencies;
	inviteId: MembershipInviteWithToken["id"];
	createParams: CreateInvite.Params;
	logger: Logger;
}): Promise<CreateInvite.Warning | undefined> {
	if (!params.dependencies.notifyExternalInviteStatus) {
		return undefined;
	}

	try {
		const statusUpdateResult =
			await params.dependencies.notifyExternalInviteStatus({
				externalRef: params.createParams.externalRef,
				externalSource: params.createParams.externalSource,
			});
		if (statusUpdateResult.outcome === "failed") {
			params.logger.warn({
				event: "memberships.create_invite.external_status_update_failed",
				details: {
					inviteId: params.inviteId,
					externalRef: params.createParams.externalRef,
					externalSource: params.createParams.externalSource,
					error: statusUpdateResult.error,
				},
			});
			return {
				code: "external_status_update_failed",
				message: EXTERNAL_STATUS_UPDATE_WARNING_MESSAGE,
			};
		}
	} catch (error) {
		params.logger.error({
			event: "memberships.create_invite.external_status_update_failed",
			details: {
				inviteId: params.inviteId,
				externalRef: params.createParams.externalRef,
				externalSource: params.createParams.externalSource,
				error: error instanceof Error ? error.message : String(error),
			},
		});
		return {
			code: "external_status_update_failed",
			message: EXTERNAL_STATUS_UPDATE_WARNING_MESSAGE,
		};
	}

	return undefined;
}

async function resolveStripeCustomerIdForInvite(params: {
	inviteRepository: InviteRepository;
	subscriptionRepository?: SubscriptionRepository | undefined;
	userId: UserId;
	logger: Logger;
}): Promise<StripeCustomerId | undefined> {
	const [latestInvite, existingSubscription] = await Promise.all([
		params.inviteRepository.getLatestByUserId(params.userId),
		params.subscriptionRepository?.getByUserId(params.userId) ??
			Promise.resolve(null),
	]);

	if (
		latestInvite?.stripeCustomerId &&
		existingSubscription?.stripeCustomerId &&
		latestInvite.stripeCustomerId !== existingSubscription.stripeCustomerId
	) {
		params.logger.warn({
			event: "memberships.create_invite.stripe_customer_id_mismatch",
			details: {
				userId: params.userId,
				latestInviteId: latestInvite.id,
				latestInviteCustomerId: latestInvite.stripeCustomerId,
				subscriptionCustomerId: existingSubscription.stripeCustomerId,
			},
		});
	}

	return (
		existingSubscription?.stripeCustomerId ??
		latestInvite?.stripeCustomerId ??
		undefined
	);
}

function resolveInviteTimestamps(
	clock: Clock,
	inviteExpiryDays: number,
): { now: Date; expiresAt: Date } {
	const now = clock.now();
	return {
		now,
		expiresAt: new Date(now.getTime() + inviteExpiryDays * DAYS_TO_MS),
	};
}

function createInviteRecord(params: {
	inviteRepository: InviteRepository;
	userId: UserId;
	expiresAt: Date;
	createdBy: UserId | undefined;
	stripeCustomerId: StripeCustomerId | undefined;
	trialDaysOverride: number | undefined;
}): Promise<MembershipInviteWithToken> {
	return params.inviteRepository.create({
		userId: params.userId,
		expiresAt: params.expiresAt,
		createdBy: params.createdBy,
		stripeCustomerId: params.stripeCustomerId,
		trialDaysOverride: params.trialDaysOverride,
	});
}

async function resolveInviteWarningAfterEmail(params: {
	dependencies: CreateInviteDependencies;
	emailGateway: EmailGateway;
	invite: MembershipInviteWithToken;
	expiresAt: Date;
	whatsappRedirectUrl: string;
	whatsappQrCodeUrl?: string | undefined;
	avatarName: string;
	brandImageUrl?: string | undefined;
	brandHomepageUrl?: string | undefined;
	brandName?: string | undefined;
	createParams: CreateInvite.Params;
	logger: Logger;
}): Promise<CreateInvite.Warning | undefined> {
	const emailSent = await sendInviteEmail({
		emailGateway: params.emailGateway,
		invite: params.invite,
		expiresAt: params.expiresAt,
		whatsappRedirectUrl: params.whatsappRedirectUrl,
		whatsappQrCodeUrl: params.whatsappQrCodeUrl,
		avatarName: params.avatarName,
		brandImageUrl: params.brandImageUrl,
		brandHomepageUrl: params.brandHomepageUrl,
		brandName: params.brandName,
		logger: params.logger,
	});
	if (!emailSent) {
		return undefined;
	}
	return await syncExternalInviteStatus({
		dependencies: params.dependencies,
		inviteId: params.invite.id,
		createParams: params.createParams,
		logger: params.logger,
	});
}

export function createCreateInvite(dependencies: CreateInviteDependencies) {
	const {
		inviteRepository,
		subscriptionRepository,
		clock,
		inviteExpiryDays,
		emailGateway,
		whatsappRedirectUrl,
		whatsappQrCodeUrl,
		avatarName,
		brandImageUrl,
		brandHomepageUrl,
		brandName,
	} = dependencies;
	const logger =
		dependencies.logger ?? createLogger("memberships.create_invite");
	return async function createInvite(
		params: CreateInvite.Params,
	): Promise<CreateInvite.Result> {
		const { now, expiresAt } = resolveInviteTimestamps(clock, inviteExpiryDays);
		logger.info({
			event: "memberships.create_invite.started",
			details: { hasName: !!params.name, createdBy: params.createdBy },
		});

		const userId = await resolveOrCreateExternalUserId({
			dependencies,
			createParams: params,
			now,
		});
		const stripeCustomerId = await resolveStripeCustomerIdForInvite({
			inviteRepository,
			subscriptionRepository,
			userId,
			logger,
		});

		const invite = await createInviteRecord({
			inviteRepository,
			userId,
			expiresAt,
			createdBy: params.createdBy,
			stripeCustomerId,
			trialDaysOverride: params.trialDaysOverride,
		});
		logger.info({
			event: "memberships.create_invite.invite_created",
			details: {
				inviteId: invite.id,
				expiresAt: expiresAt.toISOString(),
				userId,
			},
		});
		const warning = await resolveInviteWarningAfterEmail({
			dependencies,
			emailGateway,
			invite,
			expiresAt,
			whatsappRedirectUrl,
			whatsappQrCodeUrl,
			avatarName,
			brandImageUrl,
			brandHomepageUrl,
			brandName,
			createParams: params,
			logger,
		});
		// TODO: Queue email sending for reliability and retry capability

		return warning ? { invite, warning } : { invite };
	};
}
