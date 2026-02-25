import { type NormalizedEmail, normalizedEmailSchema } from "@/modules/kernel";
import type { MembershipInviteWithToken } from "../../domain";
import { InviteEmailMismatchError } from "../../domain";
import type { StripeCheckoutSession } from "../ports/stripe-gateway";

export function resolveInviteEmail(
	session: StripeCheckoutSession,
	invite: MembershipInviteWithToken,
): NormalizedEmail {
	const customerEmail = session.customerEmail ?? invite.email;
	const normalizedEmail = normalizedEmailSchema.parse(customerEmail);

	if (normalizedEmail.toLowerCase() !== invite.email.toLowerCase()) {
		throw new InviteEmailMismatchError(invite.email, customerEmail);
	}

	return normalizedEmail;
}
