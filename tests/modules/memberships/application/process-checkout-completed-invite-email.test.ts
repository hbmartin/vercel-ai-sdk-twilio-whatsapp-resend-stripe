import { describe, expect, it } from "vitest";
import { asUserId } from "@/modules/kernel/domain";
import type { StripeCheckoutSession } from "@/modules/memberships/application/ports/stripe-gateway";
import { resolveInviteEmail } from "@/modules/memberships/application/use-cases/process-checkout-completed-invite-email";
import type { MembershipInviteWithToken } from "@/modules/memberships/domain";
import {
	asInviteId,
	asInviteToken,
	asStripeCheckoutSessionId,
	InviteEmailMismatchError,
} from "@/modules/memberships/domain";

function buildInvite(
	overrides: Partial<MembershipInviteWithToken> = {},
): MembershipInviteWithToken {
	return {
		id: asInviteId("invite_1"),
		userId: asUserId("user_1"),
		token: asInviteToken(`token_${"b".repeat(32)}`),
		email: "member@example.com",
		name: "Member",
		phone: "+15555550123",
		status: "pre_payment",
		stripeCustomerId: null,
		stripeCheckoutSessionId: null,
		trialDaysOverride: null,
		expiresAt: null,
		completedAt: null,
		revokedAt: null,
		createdAt: new Date("2026-01-01T00:00:00.000Z"),
		createdBy: null,
		...overrides,
	};
}

function buildSession(
	overrides: Partial<StripeCheckoutSession> = {},
): StripeCheckoutSession {
	return {
		id: asStripeCheckoutSessionId("cs_test_123"),
		url: null,
		customerId: null,
		customerEmail: "member@example.com",
		customerPhone: null,
		subscriptionId: null,
		status: "complete",
		metadata: {},
		...overrides,
	};
}

describe("process checkout completed invite email", () => {
	it("accepts case-insensitive email match", () => {
		const result = resolveInviteEmail(
			buildSession({ customerEmail: "MEMBER@EXAMPLE.COM" }),
			buildInvite(),
		);

		expect(result).toBe("member@example.com");
	});

	it("falls back to invite email when Stripe email is missing", () => {
		const result = resolveInviteEmail(
			buildSession({ customerEmail: null }),
			buildInvite(),
		);

		expect(result).toBe("member@example.com");
	});

	it("throws when Stripe email mismatches invite email", () => {
		expect(() =>
			resolveInviteEmail(
				buildSession({ customerEmail: "other@example.com" }),
				buildInvite(),
			),
		).toThrowError(InviteEmailMismatchError);
	});
});
