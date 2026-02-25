/**
 * Branded ID types for membership entities.
 */

import { ensureNonEmptyId, IdValidationError } from "@/modules/kernel/domain";

declare const InviteIdBrand: unique symbol;
declare const InviteTokenBrand: unique symbol;
declare const MembershipSubscriptionIdBrand: unique symbol;
declare const StripeCustomerIdBrand: unique symbol;
declare const StripeSubscriptionIdBrand: unique symbol;
declare const StripeEventIdBrand: unique symbol;
declare const StripePriceIdBrand: unique symbol;
declare const MembershipTierIdBrand: unique symbol;
declare const StripeCheckoutSessionIdBrand: unique symbol;
declare const StripeIdempotencyKeyBrand: unique symbol;

export type InviteId = string & {
	readonly [InviteIdBrand]: typeof InviteIdBrand;
};

export type InviteToken = string & {
	readonly [InviteTokenBrand]: typeof InviteTokenBrand;
};

export type MembershipSubscriptionId = string & {
	readonly [MembershipSubscriptionIdBrand]: typeof MembershipSubscriptionIdBrand;
};

export type StripeCustomerId = string & {
	readonly [StripeCustomerIdBrand]: typeof StripeCustomerIdBrand;
};

export type StripeSubscriptionId = string & {
	readonly [StripeSubscriptionIdBrand]: typeof StripeSubscriptionIdBrand;
};

export type StripeEventId = string & {
	readonly [StripeEventIdBrand]: typeof StripeEventIdBrand;
};

export type StripePriceId = string & {
	readonly [StripePriceIdBrand]: typeof StripePriceIdBrand;
};

export type MembershipTierId = string & {
	readonly [MembershipTierIdBrand]: typeof MembershipTierIdBrand;
};

export type StripeCheckoutSessionId = string & {
	readonly [StripeCheckoutSessionIdBrand]: typeof StripeCheckoutSessionIdBrand;
};

export type StripeIdempotencyKey = string & {
	readonly [StripeIdempotencyKeyBrand]: typeof StripeIdempotencyKeyBrand;
};

/**
 * Brands a string as an InviteId (the database row identifier for an invite).
 * Use this for operations that reference invites by their database ID (e.g., revoke, lookup).
 */
export function asInviteId(id: string): InviteId {
	ensureNonEmptyId(id, "InviteId");
	return id as InviteId;
}

const TOKEN_MIN_LENGTH = 32;

/**
 * Brands a string as an InviteToken (the secure token sent in invitation links).
 * Use this for operations that consume or generate invite URLs (e.g., accepting an invite).
 * Requires at least 32 characters to ensure cryptographic strength.
 */
export function asInviteToken(token: string): InviteToken {
	ensureNonEmptyId(token, "InviteToken");
	if (token.length < TOKEN_MIN_LENGTH) {
		throw new IdValidationError(
			"InviteToken",
			token,
			`InviteToken must be at least ${TOKEN_MIN_LENGTH} characters`,
		);
	}
	return token as InviteToken;
}

export function asMembershipSubscriptionId(
	id: string,
): MembershipSubscriptionId {
	ensureNonEmptyId(id, "MembershipSubscriptionId");
	return id as MembershipSubscriptionId;
}

const STRIPE_CUSTOMER_PREFIX = "cus_";

export function asStripeCustomerId(id: string): StripeCustomerId {
	ensureNonEmptyId(id, "StripeCustomerId");
	if (!id.startsWith(STRIPE_CUSTOMER_PREFIX)) {
		throw new IdValidationError(
			"StripeCustomerId",
			id,
			`StripeCustomerId must start with "${STRIPE_CUSTOMER_PREFIX}"`,
		);
	}
	return id as StripeCustomerId;
}

const STRIPE_SUBSCRIPTION_PREFIX = "sub_";

export function asStripeSubscriptionId(id: string): StripeSubscriptionId {
	ensureNonEmptyId(id, "StripeSubscriptionId");
	if (!id.startsWith(STRIPE_SUBSCRIPTION_PREFIX)) {
		throw new IdValidationError(
			"StripeSubscriptionId",
			id,
			`StripeSubscriptionId must start with "${STRIPE_SUBSCRIPTION_PREFIX}"`,
		);
	}
	return id as StripeSubscriptionId;
}

const STRIPE_EVENT_PREFIX = "evt_";

export function asStripeEventId(id: string): StripeEventId {
	ensureNonEmptyId(id, "StripeEventId");
	if (!id.startsWith(STRIPE_EVENT_PREFIX)) {
		throw new IdValidationError(
			"StripeEventId",
			id,
			`StripeEventId must start with "${STRIPE_EVENT_PREFIX}"`,
		);
	}
	return id as StripeEventId;
}
const STRIPE_PRICE_PREFIX = "price_";
export function asStripePriceId(id: string): StripePriceId {
	ensureNonEmptyId(id, "StripePriceId");
	if (!id.startsWith(STRIPE_PRICE_PREFIX)) {
		throw new IdValidationError(
			"StripePriceId",
			id,
			`StripePriceId must start with "${STRIPE_PRICE_PREFIX}"`,
		);
	}
	return id as StripePriceId;
}

export function asMembershipTierId(id: string): MembershipTierId {
	ensureNonEmptyId(id, "MembershipTierId");
	return id as MembershipTierId;
}

const STRIPE_CHECKOUT_SESSION_PREFIX = "cs_";

export function asStripeCheckoutSessionId(id: string): StripeCheckoutSessionId {
	ensureNonEmptyId(id, "StripeCheckoutSessionId");
	if (!id.startsWith(STRIPE_CHECKOUT_SESSION_PREFIX)) {
		throw new IdValidationError(
			"StripeCheckoutSessionId",
			id,
			`StripeCheckoutSessionId must start with "${STRIPE_CHECKOUT_SESSION_PREFIX}"`,
		);
	}
	return id as StripeCheckoutSessionId;
}

const STRIPE_IDEMPOTENCY_KEY_MAX_LENGTH = 255;

export function asStripeIdempotencyKey(value: string): StripeIdempotencyKey {
	ensureNonEmptyId(value, "StripeIdempotencyKey");
	if (value.length > STRIPE_IDEMPOTENCY_KEY_MAX_LENGTH) {
		throw new IdValidationError(
			"StripeIdempotencyKey",
			value,
			`StripeIdempotencyKey must be at most ${STRIPE_IDEMPOTENCY_KEY_MAX_LENGTH} characters`,
		);
	}
	return value as StripeIdempotencyKey;
}
