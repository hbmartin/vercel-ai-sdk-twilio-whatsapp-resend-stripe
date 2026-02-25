import type { InviteToken, StripeCheckoutSessionId } from "../../domain";
import { StripeCheckoutSessionUrlMissingError } from "../../domain";

export function deriveCheckoutUrls(params: {
	baseUrl: string;
	inviteToken: InviteToken;
}): { successUrl: string; cancelUrl: string } {
	return {
		successUrl: `${params.baseUrl}/welcome?session_id={CHECKOUT_SESSION_ID}`,
		cancelUrl: `${params.baseUrl}/invite/${params.inviteToken}`,
	};
}

export function resolveCheckoutUrl(params: {
	sessionId: StripeCheckoutSessionId;
	url: string | null | undefined;
}): string {
	if (!params.url) {
		throw new StripeCheckoutSessionUrlMissingError(params.sessionId);
	}
	return params.url;
}
