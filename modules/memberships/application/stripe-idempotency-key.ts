import { createHash } from "node:crypto";
import {
	asStripeIdempotencyKey,
	type InviteId,
	type MembershipTierId,
	type StripeCheckoutSessionId,
	type StripeIdempotencyKey,
} from "../domain";

export interface DeriveCheckoutIdempotencyKeyParams {
	inviteId: InviteId;
	tierId: MembershipTierId;
	previousSessionId?: StripeCheckoutSessionId | undefined;
}

const STRIPE_IDEMPOTENCY_KEY_MAX_LENGTH = 255;
const CHECKOUT_IDEMPOTENCY_PREFIX = "checkout";
const CHECKOUT_IDEMPOTENCY_RETRY_PREFIX = `${CHECKOUT_IDEMPOTENCY_PREFIX}:retry`;

function buildRawCheckoutIdempotencyKey(
	params: DeriveCheckoutIdempotencyKeyParams,
): string {
	const suffix = params.previousSessionId
		? `:retry:${params.previousSessionId}`
		: "";
	return `${CHECKOUT_IDEMPOTENCY_PREFIX}:${params.inviteId}:tier:${params.tierId}${suffix}`;
}

function buildHashedCheckoutIdempotencyKey(
	params: DeriveCheckoutIdempotencyKeyParams,
	rawKey: string,
): string {
	const digest = createHash("sha256").update(rawKey).digest("hex");
	return params.previousSessionId
		? `${CHECKOUT_IDEMPOTENCY_RETRY_PREFIX}:${digest}`
		: `${CHECKOUT_IDEMPOTENCY_PREFIX}:${digest}`;
}

/**
 * Derives a deterministic idempotency key for checkout session creation.
 * Keys are scoped by invite and tier.
 * When rotating an expired/missing session, we salt by previous session id
 * so Stripe can create a replacement instead of replaying the old response.
 */
export function deriveCheckoutIdempotencyKey(
	params: DeriveCheckoutIdempotencyKeyParams,
): StripeIdempotencyKey {
	const rawKey = buildRawCheckoutIdempotencyKey(params);
	if (rawKey.length <= STRIPE_IDEMPOTENCY_KEY_MAX_LENGTH) {
		return asStripeIdempotencyKey(rawKey);
	}

	return asStripeIdempotencyKey(
		buildHashedCheckoutIdempotencyKey(params, rawKey),
	);
}
