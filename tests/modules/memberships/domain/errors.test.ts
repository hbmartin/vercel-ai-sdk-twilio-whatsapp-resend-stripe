import { describe, expect, it } from "vitest";
import {
	ActiveSubscriptionExistsError,
	CheckoutSessionNotFoundError,
	DuplicateStripeEventError,
	InvalidEmailError,
	InvalidExternalRefError,
	InvalidExternalSourceError,
	InvalidTierError,
	InviteAlreadyUsedError,
	InviteCheckoutSessionExistsError,
	InviteCheckoutSessionMismatchError,
	InvitedUserNotFoundError,
	InviteEmailMismatchError,
	InviteExpiredError,
	InviteNotFoundError,
	InviteRevokedError,
	InviteStripeSessionUpdateError,
	StripeGatewayRequestFailedError,
	StripeWebhookSignatureError,
	SubscriptionNotFoundError,
	UserAlreadyExistsError,
} from "@/modules/memberships/domain/errors";
import {
	asInviteId,
	asInviteToken,
	asMembershipTierId,
	asStripeCheckoutSessionId,
	asStripeCustomerId,
} from "@/modules/memberships/domain/ids";

describe("domain/errors", () => {
	describe("InviteNotFoundError", () => {
		it("creates error with correct properties", () => {
			const token = asInviteToken("a".repeat(48));
			const error = new InviteNotFoundError(token);

			expect(error.name).toBe("InviteNotFoundError");
			expect(error.code).toBe("not_found:membership_invite");
			expect(error.message).toBe("Invite not found.");
			expect(error.category).toBe("not_found");
			expect(error.details).toEqual({ token });
		});
	});

	describe("InviteCheckoutSessionExistsError", () => {
		it("creates error with correct properties", () => {
			const details = {
				inviteId: asInviteId("inv_123"),
				stripeCheckoutSessionId: asStripeCheckoutSessionId("cs_test123"),
			};
			const error = new InviteCheckoutSessionExistsError(details);

			expect(error.name).toBe("InviteCheckoutSessionExistsError");
			expect(error.code).toBe("conflict:invite_checkout_session_exists");
			expect(error.message).toBe(
				"Checkout session already exists for this invite.",
			);
			expect(error.category).toBe("conflict");
			expect(error.details).toEqual(details);
		});
	});

	describe("InviteCheckoutSessionMismatchError", () => {
		it("creates error with correct properties", () => {
			const details = {
				inviteId: asInviteId("inv_123"),
				expectedSessionId: asStripeCheckoutSessionId("cs_expected_123"),
				actualSessionId: asStripeCheckoutSessionId("cs_actual_123"),
			};
			const error = new InviteCheckoutSessionMismatchError(details);

			expect(error.name).toBe("InviteCheckoutSessionMismatchError");
			expect(error.code).toBe("conflict:invite_checkout_session_mismatch");
			expect(error.message).toBe(
				"Checkout session does not match the session linked to this invite.",
			);
			expect(error.category).toBe("conflict");
			expect(error.details).toEqual(details);
		});
	});

	describe("InviteStripeSessionUpdateError", () => {
		it("creates error with customer id", () => {
			const details = {
				inviteId: asInviteId("inv_123"),
				stripeCheckoutSessionId: asStripeCheckoutSessionId("cs_test123"),
				stripeCustomerId: asStripeCustomerId("cus_test123"),
			};
			const error = new InviteStripeSessionUpdateError(details);

			expect(error.name).toBe("InviteStripeSessionUpdateError");
			expect(error.code).toBe(
				"server_error:invite_stripe_session_update_failed",
			);
			expect(error.message).toContain("inv_123");
			expect(error.message).toContain("cs_test123");
			expect(error.message).toContain("cus_test123");
			expect(error.category).toBe("system");
		});

		it("creates error without customer id", () => {
			const details = {
				inviteId: asInviteId("inv_123"),
				stripeCheckoutSessionId: asStripeCheckoutSessionId("cs_test123"),
				stripeCustomerId: null,
			};
			const error = new InviteStripeSessionUpdateError(details);

			expect(error.message).toContain("none");
			expect(error.details?.stripeCustomerId).toBeUndefined();
		});

		it("creates error with undefined customer id", () => {
			const details = {
				inviteId: asInviteId("inv_123"),
				stripeCheckoutSessionId: asStripeCheckoutSessionId("cs_test123"),
				stripeCustomerId: undefined,
			};
			const error = new InviteStripeSessionUpdateError(details);

			expect(error.message).toContain("none");
		});
	});

	describe("InviteExpiredError", () => {
		it("creates error with correct properties", () => {
			const token = asInviteToken("a".repeat(48));
			const error = new InviteExpiredError(token);

			expect(error.name).toBe("InviteExpiredError");
			expect(error.code).toBe("bad_request:invite_expired");
			expect(error.message).toBe("This invite has expired.");
			expect(error.category).toBe("bad_request");
			expect(error.details).toEqual({ token });
		});
	});

	describe("InviteRevokedError", () => {
		it("creates error with correct properties", () => {
			const token = asInviteToken("a".repeat(48));
			const error = new InviteRevokedError(token);

			expect(error.name).toBe("InviteRevokedError");
			expect(error.code).toBe("bad_request:invite_revoked");
			expect(error.message).toBe("This invite has been revoked.");
			expect(error.category).toBe("bad_request");
			expect(error.details).toEqual({ token });
		});
	});

	describe("InviteAlreadyUsedError", () => {
		it("creates error with correct properties", () => {
			const token = asInviteToken("a".repeat(48));
			const error = new InviteAlreadyUsedError(token);

			expect(error.name).toBe("InviteAlreadyUsedError");
			expect(error.code).toBe("bad_request:invite_already_used");
			expect(error.message).toBe("This invite has already been used.");
			expect(error.category).toBe("bad_request");
			expect(error.details).toEqual({ token });
		});
	});

	describe("ActiveSubscriptionExistsError", () => {
		it("creates error with correct properties", () => {
			const error = new ActiveSubscriptionExistsError("test@example.com");

			expect(error.name).toBe("ActiveSubscriptionExistsError");
			expect(error.code).toBe("conflict:active_subscription_exists");
			expect(error.message).toBe(
				"An active subscription already exists for this email.",
			);
			expect(error.category).toBe("conflict");
			expect(error.details).toEqual({ email: "test@example.com" });
		});
	});

	describe("UserAlreadyExistsError", () => {
		it("creates error with correct properties", () => {
			const error = new UserAlreadyExistsError("test@example.com");

			expect(error.name).toBe("UserAlreadyExistsError");
			expect(error.code).toBe("conflict:user_already_exists");
			expect(error.message).toBe(
				"A user with this email or phone already exists.",
			);
			expect(error.category).toBe("conflict");
			expect(error.details).toEqual({ identifier: "test@example.com" });
		});
	});

	describe("InvitedUserNotFoundError", () => {
		it("creates error with correct properties", () => {
			const error = new InvitedUserNotFoundError("user_123");

			expect(error.name).toBe("InvitedUserNotFoundError");
			expect(error.code).toBe("not_found:membership_invited_user");
			expect(error.message).toBe(
				"Invited user not found during checkout completion.",
			);
			expect(error.category).toBe("not_found");
			expect(error.details).toEqual({ userId: "user_123" });
		});
	});

	describe("InvalidTierError", () => {
		it("creates error with string tier id", () => {
			const error = new InvalidTierError("invalid_tier");

			expect(error.name).toBe("InvalidTierError");
			expect(error.code).toBe("bad_request:invalid_tier");
			expect(error.message).toBe("The selected membership tier is invalid.");
			expect(error.category).toBe("bad_request");
			expect(error.details).toEqual({ tierId: "invalid_tier" });
		});

		it("creates error with branded tier id", () => {
			const tierId = asMembershipTierId("standard");
			const error = new InvalidTierError(tierId);

			expect(error.details).toEqual({ tierId: "standard" });
		});
	});

	describe("SubscriptionNotFoundError", () => {
		it("creates error with correct properties", () => {
			const details = { userId: "user_123", stripeId: "sub_test" };
			const error = new SubscriptionNotFoundError(details);

			expect(error.name).toBe("SubscriptionNotFoundError");
			expect(error.code).toBe("not_found:subscription");
			expect(error.message).toBe("Subscription not found.");
			expect(error.category).toBe("not_found");
			expect(error.details).toEqual(details);
		});
	});

	describe("DuplicateStripeEventError", () => {
		it("creates error with string event id", () => {
			const error = new DuplicateStripeEventError("evt_test123");

			expect(error.name).toBe("DuplicateStripeEventError");
			expect(error.code).toBe("conflict:duplicate_stripe_event");
			expect(error.message).toBe(
				"This Stripe event has already been processed.",
			);
			expect(error.category).toBe("conflict");
			expect(error.details).toEqual({ eventId: "evt_test123" });
		});
	});

	describe("StripeWebhookSignatureError", () => {
		it("creates error with custom message", () => {
			const message = "Invalid signature provided";
			const error = new StripeWebhookSignatureError(message);

			expect(error.name).toBe("StripeWebhookSignatureError");
			expect(error.code).toBe("unauthorized:stripe_webhook_signature");
			expect(error.message).toBe(message);
			expect(error.category).toBe("unauthorized");
		});
	});

	describe("StripeGatewayRequestFailedError", () => {
		it("creates error with operation details", () => {
			const error = new StripeGatewayRequestFailedError({
				operation: "checkout.sessions.retrieve",
				message: "Stripe unavailable",
				statusCode: 503,
				stripeCode: "api_error",
				stripeType: "api_error",
				requestId: "req_123",
			});

			expect(error.name).toBe("StripeGatewayRequestFailedError");
			expect(error.code).toBe("server_error:stripe_gateway_request_failed");
			expect(error.category).toBe("system");
			expect(error.cause).toBe("Stripe unavailable");
			expect(error.details).toEqual({
				operation: "checkout.sessions.retrieve",
				statusCode: 503,
				stripeCode: "api_error",
				stripeType: "api_error",
				requestId: "req_123",
			});
		});
	});

	describe("CheckoutSessionNotFoundError", () => {
		it("creates error with correct properties", () => {
			const error = new CheckoutSessionNotFoundError("cs_test123");

			expect(error.name).toBe("CheckoutSessionNotFoundError");
			expect(error.code).toBe("not_found:checkout_session");
			expect(error.message).toBe("Checkout session not found.");
			expect(error.category).toBe("not_found");
			expect(error.details).toEqual({ sessionId: "cs_test123" });
		});
	});

	describe("InviteEmailMismatchError", () => {
		it("creates error with correct properties", () => {
			const error = new InviteEmailMismatchError(
				"expected@example.com",
				"actual@example.com",
			);

			expect(error.name).toBe("InviteEmailMismatchError");
			expect(error.code).toBe("bad_request:invite_email_mismatch");
			expect(error.message).toBe(
				"The email used in checkout does not match the invite email.",
			);
			expect(error.category).toBe("bad_request");
			expect(error.details).toEqual({
				expectedEmail: "expected@example.com",
				actualEmail: "actual@example.com",
			});
		});
	});

	describe("InvalidEmailError", () => {
		it("creates error with correct properties", () => {
			const error = new InvalidEmailError("not-an-email");

			expect(error.name).toBe("InvalidEmailError");
			expect(error.code).toBe("bad_request:invalid_email");
			expect(error.message).toBe("Invalid email address.");
			expect(error.category).toBe("bad_request");
			expect(error.details).toEqual({ email: "not-an-email" });
		});
	});

	describe("InvalidExternalRefError", () => {
		it("creates error with correct properties", () => {
			const error = new InvalidExternalRefError("external-ref");

			expect(error.name).toBe("InvalidExternalRefError");
			expect(error.code).toBe("bad_request:invalid_external_ref");
			expect(error.message).toBe("Invalid external reference.");
			expect(error.category).toBe("bad_request");
			expect(error.details).toEqual({ externalRef: "external-ref" });
		});
	});

	describe("InvalidExternalSourceError", () => {
		it("creates error with correct properties", () => {
			const error = new InvalidExternalSourceError("attio");

			expect(error.name).toBe("InvalidExternalSourceError");
			expect(error.code).toBe("bad_request:invalid_external_source");
			expect(error.message).toBe("Invalid external source.");
			expect(error.category).toBe("bad_request");
			expect(error.details).toEqual({ externalSource: "attio" });
		});
	});
});
