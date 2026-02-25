import { describe, expect, it } from "vitest";
import { deriveCheckoutIdempotencyKey } from "@/modules/memberships/application/stripe-idempotency-key";
import {
	asInviteId,
	asMembershipTierId,
	asStripeCheckoutSessionId,
} from "@/modules/memberships/domain/ids";

describe("deriveCheckoutIdempotencyKey", () => {
	const tierId = asMembershipTierId("standard");

	it("returns a deterministic idempotency key for the same invite and tier", () => {
		const inviteId = asInviteId("invite-123");

		const key1 = deriveCheckoutIdempotencyKey({ inviteId, tierId });
		const key2 = deriveCheckoutIdempotencyKey({ inviteId, tierId });

		expect(key1).toBe(key2);
		expect(key1).toBe("checkout:invite-123:tier:standard");
	});

	it("returns different keys for different invite ids", () => {
		const inviteId1 = asInviteId("invite-123");
		const inviteId2 = asInviteId("invite-456");

		const key1 = deriveCheckoutIdempotencyKey({ inviteId: inviteId1, tierId });
		const key2 = deriveCheckoutIdempotencyKey({ inviteId: inviteId2, tierId });

		expect(key1).not.toBe(key2);
	});

	it("derives retry keys when rotating a previous checkout session", () => {
		const inviteId = asInviteId("invite-123");
		const key = deriveCheckoutIdempotencyKey({
			inviteId,
			tierId,
			previousSessionId: asStripeCheckoutSessionId("cs_prev_123"),
		});

		expect(key).toBe("checkout:invite-123:tier:standard:retry:cs_prev_123");
	});

	it("derives different retry keys for different tiers from the same previous session", () => {
		const inviteId = asInviteId("invite-123");
		const previousSessionId = asStripeCheckoutSessionId("cs_prev_123");

		const standardKey = deriveCheckoutIdempotencyKey({
			inviteId,
			tierId: asMembershipTierId("standard"),
			previousSessionId,
		});
		const premiumKey = deriveCheckoutIdempotencyKey({
			inviteId,
			tierId: asMembershipTierId("premium"),
			previousSessionId,
		});

		expect(standardKey).not.toBe(premiumKey);
	});

	it("derives a deterministic hashed key when the raw key would be too long", () => {
		const longInviteId = asInviteId("a".repeat(250));
		const key1 = deriveCheckoutIdempotencyKey({
			inviteId: longInviteId,
			tierId,
		});
		const key2 = deriveCheckoutIdempotencyKey({
			inviteId: longInviteId,
			tierId,
		});

		expect(key1).toBe(key2);
		expect(key1).toMatch(/^checkout:[a-f0-9]{64}$/);
		expect(key1.length).toBeLessThanOrEqual(255);
	});

	it("derives retry-scoped hashed keys for oversized retry inputs", () => {
		const longInviteId = asInviteId("a".repeat(250));
		const longPreviousSessionId = asStripeCheckoutSessionId(
			`cs_${"b".repeat(300)}`,
		);

		const key = deriveCheckoutIdempotencyKey({
			inviteId: longInviteId,
			tierId,
			previousSessionId: longPreviousSessionId,
		});

		expect(key).toMatch(/^checkout:retry:[a-f0-9]{64}$/);
		expect(key.length).toBeLessThanOrEqual(255);
	});
});
