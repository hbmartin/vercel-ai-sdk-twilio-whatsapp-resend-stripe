import type Stripe from "stripe";
import type { NormalizedEmail } from "@/modules/kernel";
import type {
	InviteId,
	InviteToken,
	MembershipTierId,
	StripeCheckoutSessionId,
	StripeCustomerId,
	StripeIdempotencyKey,
	StripePriceId,
	StripeSubscriptionId,
	SubscriptionStatus,
} from "../../domain";

export interface CreateCheckoutSessionParams {
	customerEmail: NormalizedEmail;
	customerName?: string | undefined;
	customerPhone?: string | undefined;
	stripePriceId: StripePriceId;
	trialDays: number;
	successUrl: string;
	cancelUrl: string;
	inviteId?: InviteId | undefined;
	metadata: {
		inviteToken: InviteToken;
		tierId: MembershipTierId;
	};
	existingCustomerId?: StripeCustomerId | undefined;
	idempotencyKey: StripeIdempotencyKey;
	expiresAtUnixSeconds: number;
}

export interface CheckoutSessionResult {
	id: StripeCheckoutSessionId;
	url: string;
	customerId: StripeCustomerId | null;
}

export interface StripeCheckoutSession {
	id: StripeCheckoutSessionId;
	url?: string | null;
	customerId: StripeCustomerId | null;
	customerEmail: string | null;
	customerPhone: string | null;
	subscriptionId: StripeSubscriptionId | null;
	status: "open" | "complete" | "expired";
	metadata: {
		inviteToken?: string | undefined;
		tierId?: string | undefined;
	};
}

export interface StripeSubscription {
	id: StripeSubscriptionId;
	customerId: StripeCustomerId;
	status: SubscriptionStatus;
	currentPeriodStart: Date;
	currentPeriodEnd: Date;
	trialEnd: Date | null;
	canceledAt: Date | null;
	latestInvoiceId: string | null;
}

export type StripeInvoiceStatus =
	| "draft"
	| "open"
	| "paid"
	| "uncollectible"
	| "void";

export interface StripeInvoice {
	id: string;
	hostedInvoiceUrl: string | null;
	invoicePdf: string | null;
	status: StripeInvoiceStatus;
}

export type ExpireCheckoutSessionResult =
	| "expired"
	| "already_terminal"
	| "not_found";

export interface VerifyWebhookResult {
	event: Stripe.Event;
}

export interface StripeGateway {
	createCheckoutSession(
		params: CreateCheckoutSessionParams,
	): Promise<CheckoutSessionResult>;
	/**
	 * Retrieves a checkout session from Stripe.
	 * @throws {StripeGatewayRequestFailedError} When Stripe returns a non-not-found error
	 * @returns The checkout session or null if not found in Stripe
	 */
	getCheckoutSession(
		sessionId: StripeCheckoutSessionId,
	): Promise<StripeCheckoutSession | null>;
	/**
	 * Expires an open checkout session when a replacement session is being created.
	 * @throws {StripeGatewayRequestFailedError} When Stripe returns an unexpected error
	 */
	expireCheckoutSession(
		sessionId: StripeCheckoutSessionId,
	): Promise<ExpireCheckoutSessionResult>;
	/**
	 * Retrieves a subscription from Stripe.
	 * @throws {StripeSubscriptionCustomerMissingError} When subscription has missing/invalid customer data
	 * @throws {StripeSubscriptionBillingPeriodMissingError} When subscription is missing billing period data
	 * @returns The subscription or null if not found in Stripe
	 */
	getSubscription(
		subscriptionId: StripeSubscriptionId,
	): Promise<StripeSubscription | null>;
	/**
	 * Retrieves an invoice from Stripe.
	 * @throws {StripeGatewayRequestFailedError} When Stripe returns a non-not-found error
	 * @returns The invoice or null if not found in Stripe
	 */
	getInvoice(invoiceId: string): Promise<StripeInvoice | null>;
	verifyWebhookSignature(
		payload: string | Buffer,
		signature: string,
	): VerifyWebhookResult;
}
