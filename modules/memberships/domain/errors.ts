import type { NormalizedEmail } from "@/modules/kernel";
import { AppError } from "@/modules/kernel/domain";
import type {
	InviteId,
	InviteToken,
	MembershipTierId,
	StripeCheckoutSessionId,
	StripeCustomerId,
	StripeEventId,
	StripeSubscriptionId,
} from "./ids";

export class InviteNotFoundError extends AppError {
	constructor(token: InviteToken) {
		super({
			code: "not_found:membership_invite",
			message: "Invite not found.",
			category: "not_found",
			details: { token },
		});
		this.name = "InviteNotFoundError";
	}
}

export interface InviteCheckoutSessionExistsErrorDetails {
	inviteId: InviteId;
	stripeCheckoutSessionId: StripeCheckoutSessionId;
}

export class InviteCheckoutSessionExistsError extends AppError {
	constructor(details: InviteCheckoutSessionExistsErrorDetails) {
		super({
			code: "conflict:invite_checkout_session_exists",
			message: "Checkout session already exists for this invite.",
			category: "conflict",
			details: { ...details },
		});
		this.name = "InviteCheckoutSessionExistsError";
	}
}

export interface InviteCheckoutSessionMismatchErrorDetails {
	inviteId: InviteId;
	expectedSessionId: StripeCheckoutSessionId | null;
	actualSessionId: StripeCheckoutSessionId;
}

export class InviteCheckoutSessionMismatchError extends AppError {
	constructor(details: InviteCheckoutSessionMismatchErrorDetails) {
		super({
			code: "conflict:invite_checkout_session_mismatch",
			message:
				"Checkout session does not match the session linked to this invite.",
			category: "conflict",
			details: { ...details },
		});
		this.name = "InviteCheckoutSessionMismatchError";
	}
}

export interface InviteStripeSessionUpdateErrorDetails {
	inviteId: InviteId;
	stripeCheckoutSessionId: StripeCheckoutSessionId;
	stripeCustomerId?: StripeCustomerId | null | undefined;
}

export class InviteStripeSessionUpdateError extends AppError {
	constructor(details: InviteStripeSessionUpdateErrorDetails) {
		const customerIdLabel = details.stripeCustomerId ?? "none";
		super({
			code: "server_error:invite_stripe_session_update_failed",
			message: `Failed to link invite ${details.inviteId} to Stripe checkout session ${details.stripeCheckoutSessionId} (customer ${customerIdLabel}).`,
			category: "system",
			details: {
				inviteId: details.inviteId,
				stripeCheckoutSessionId: details.stripeCheckoutSessionId,
				stripeCustomerId: details.stripeCustomerId ?? undefined,
			},
		});
		this.name = "InviteStripeSessionUpdateError";
	}
}

export class InviteExpiredError extends AppError {
	constructor(token: InviteToken) {
		super({
			code: "bad_request:invite_expired",
			message: "This invite has expired.",
			category: "bad_request",
			details: { token },
		});
		this.name = "InviteExpiredError";
	}
}

export class InviteRevokedError extends AppError {
	constructor(token: InviteToken) {
		super({
			code: "bad_request:invite_revoked",
			message: "This invite has been revoked.",
			category: "bad_request",
			details: { token },
		});
		this.name = "InviteRevokedError";
	}
}

export class InviteAlreadyUsedError extends AppError {
	constructor(token: InviteToken) {
		super({
			code: "bad_request:invite_already_used",
			message: "This invite has already been used.",
			category: "bad_request",
			details: { token },
		});
		this.name = "InviteAlreadyUsedError";
	}
}

export class ActiveSubscriptionExistsError extends AppError {
	constructor(email: NormalizedEmail | string) {
		super({
			code: "conflict:active_subscription_exists",
			message: "An active subscription already exists for this email.",
			category: "conflict",
			details: { email },
		});
		this.name = "ActiveSubscriptionExistsError";
	}
}

export class UserAlreadyExistsError extends AppError {
	constructor(identifier: string) {
		super({
			code: "conflict:user_already_exists",
			message: "A user with this email or phone already exists.",
			category: "conflict",
			details: { identifier },
		});
		this.name = "UserAlreadyExistsError";
	}
}

export class InvitedUserNotFoundError extends AppError {
	constructor(userId: string) {
		super({
			code: "not_found:membership_invited_user",
			message: "Invited user not found during checkout completion.",
			category: "not_found",
			details: { userId },
		});
		this.name = "InvitedUserNotFoundError";
	}
}

export class InvalidTierError extends AppError {
	constructor(tierId: MembershipTierId | string) {
		super({
			code: "bad_request:invalid_tier",
			message: "The selected membership tier is invalid.",
			category: "bad_request",
			details: { tierId },
		});
		this.name = "InvalidTierError";
	}
}

export class SubscriptionNotFoundError extends AppError {
	constructor(details: Record<string, unknown>) {
		super({
			code: "not_found:subscription",
			message: "Subscription not found.",
			category: "not_found",
			details,
		});
		this.name = "SubscriptionNotFoundError";
	}
}

export class DuplicateStripeEventError extends AppError {
	constructor(eventId: StripeEventId | string) {
		super({
			code: "conflict:duplicate_stripe_event",
			message: "This Stripe event has already been processed.",
			category: "conflict",
			details: { eventId },
		});
		this.name = "DuplicateStripeEventError";
	}
}

export class StripeWebhookSignatureError extends AppError {
	constructor(message: string, options?: { cause?: unknown }) {
		super({
			code: "unauthorized:stripe_webhook_signature",
			message,
			category: "unauthorized",
			cause: options?.cause,
		});
		this.name = "StripeWebhookSignatureError";
	}
}

export class CheckoutSessionNotFoundError extends AppError {
	constructor(sessionId: StripeCheckoutSessionId | string) {
		super({
			code: "not_found:checkout_session",
			message: "Checkout session not found.",
			category: "not_found",
			details: { sessionId },
		});
		this.name = "CheckoutSessionNotFoundError";
	}
}

export class InviteEmailMismatchError extends AppError {
	constructor(expectedEmail: string, actualEmail: string) {
		super({
			code: "bad_request:invite_email_mismatch",
			message: "The email used in checkout does not match the invite email.",
			category: "bad_request",
			details: { expectedEmail, actualEmail },
		});
		this.name = "InviteEmailMismatchError";
	}
}

export class InvalidEmailError extends AppError {
	constructor(email: string) {
		super({
			code: "bad_request:invalid_email",
			message: "Invalid email address.",
			category: "bad_request",
			details: { email },
		});
		this.name = "InvalidEmailError";
	}
}

export class InvalidExternalRefError extends AppError {
	constructor(externalRef: string) {
		super({
			code: "bad_request:invalid_external_ref",
			message: "Invalid external reference.",
			category: "bad_request",
			details: { externalRef },
		});
		this.name = "InvalidExternalRefError";
	}
}

export class InvalidExternalSourceError extends AppError {
	constructor(externalSource: string) {
		super({
			code: "bad_request:invalid_external_source",
			message: "Invalid external source.",
			category: "bad_request",
			details: { externalSource },
		});
		this.name = "InvalidExternalSourceError";
	}
}

export class StripeSubscriptionCustomerMissingError extends AppError {
	constructor(subscriptionId: StripeSubscriptionId) {
		super({
			code: "server_error:stripe_subscription_customer_missing",
			message: `Stripe subscription ${subscriptionId} has unexpected or missing customer data.`,
			category: "system",
			details: { subscriptionId },
		});
		this.name = "StripeSubscriptionCustomerMissingError";
	}
}

export class StripeCheckoutSessionUrlMissingError extends AppError {
	constructor(sessionId: StripeCheckoutSessionId) {
		super({
			code: "server_error:stripe_checkout_session_url_missing",
			message: `Stripe checkout session ${sessionId} is missing URL.`,
			category: "system",
			details: { sessionId },
		});
		this.name = "StripeCheckoutSessionUrlMissingError";
	}
}

export interface StripeGatewayRequestFailedErrorDetails {
	operation: string;
	message: string;
	statusCode?: number | undefined;
	stripeCode?: string | undefined;
	stripeType?: string | undefined;
	requestId?: string | undefined;
}

export class StripeGatewayRequestFailedError extends AppError {
	constructor(details: StripeGatewayRequestFailedErrorDetails) {
		super({
			code: "server_error:stripe_gateway_request_failed",
			message: `Stripe request failed during ${details.operation}.`,
			category: "system",
			cause: details.message,
			details: {
				operation: details.operation,
				statusCode: details.statusCode,
				stripeCode: details.stripeCode,
				stripeType: details.stripeType,
				requestId: details.requestId,
			},
		});
		this.name = "StripeGatewayRequestFailedError";
	}
}

export class StripeSubscriptionBillingPeriodMissingError extends AppError {
	constructor(
		subscriptionId: StripeSubscriptionId,
		currentPeriodStart: number | undefined,
		currentPeriodEnd: number | undefined,
	) {
		super({
			code: "server_error:stripe_subscription_billing_period_missing",
			message: `Stripe subscription ${subscriptionId} is missing billing period data.`,
			category: "system",
			details: { subscriptionId, currentPeriodStart, currentPeriodEnd },
		});
		this.name = "StripeSubscriptionBillingPeriodMissingError";
	}
}
