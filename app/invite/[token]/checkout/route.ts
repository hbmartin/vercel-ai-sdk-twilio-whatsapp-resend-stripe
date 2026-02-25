import { NextResponse } from "next/server";
import { getMembershipUseCasesIfConfigured } from "@/app/composition/memberships";
import { getAppUrl } from "@/modules/kernel/config/app-url";
import { validateExternalRedirectDestination } from "@/modules/kernel/config/redirect-policy";
import {
	createLogger,
	getRequestContext,
	runWithRequestContext,
} from "@/modules/kernel/observability";
import { isStripeConfigured } from "@/modules/memberships/config/server";
import { STANDARD_TIER_ID } from "@/modules/memberships/config/tiers";
import { asInviteToken } from "@/modules/memberships/domain";

const logger = createLogger("invite-checkout-route");

interface RouteContext {
	params: Promise<{ token: string }>;
}

type MembershipUseCases = NonNullable<
	ReturnType<typeof getMembershipUseCasesIfConfigured>
>;

const TOKEN_MIN_LENGTH = 32;

const checkoutRouteErrorCodes: Record<string, string> = {
	InviteNotFoundError: "not_found",
	InviteExpiredError: "expired",
	InviteRevokedError: "revoked",
	InviteAlreadyUsedError: "already_used",
	ActiveSubscriptionExistsError: "active_subscription",
	InvalidTierError: "invalid_tier",
	InviteCheckoutSessionExistsError: "session_exists",
	StripeGatewayRequestFailedError: "stripe_unavailable",
	StripeCheckoutSessionUrlMissingError: "stripe_session_invalid",
	InviteStripeSessionUpdateError: "stripe_session_persist_failed",
};

function buildInviteRedirectUrl(params: {
	baseUrl: string;
	token: string;
	errorCode?: string | undefined;
}): string {
	const inviteUrl = new URL(`/invite/${params.token}`, params.baseUrl);
	if (params.errorCode) {
		inviteUrl.searchParams.set("error", params.errorCode);
	}
	return inviteUrl.toString();
}

function mapCheckoutRouteErrorCode(error: unknown): string {
	if (error instanceof Error) {
		return checkoutRouteErrorCodes[error.name] ?? "unknown";
	}

	return "unknown";
}

function redirectToInvite(params: {
	baseUrl: string;
	token: string;
	errorCode: string;
}): NextResponse {
	return NextResponse.redirect(
		buildInviteRedirectUrl({
			baseUrl: params.baseUrl,
			token: params.token,
			errorCode: params.errorCode,
		}),
	);
}

type CheckoutPrerequisitesResult =
	| {
			ok: true;
			useCases: MembershipUseCases;
	  }
	| {
			ok: false;
			errorCode: string;
	  };

function resolveCheckoutPrerequisites(
	token: string,
): CheckoutPrerequisitesResult {
	if (token.length < TOKEN_MIN_LENGTH) {
		return { ok: false, errorCode: "invalid_link" };
	}

	if (!isStripeConfigured()) {
		return { ok: false, errorCode: "not_configured" };
	}

	const useCases = getMembershipUseCasesIfConfigured();
	if (!useCases) {
		return { ok: false, errorCode: "not_configured" };
	}

	return { ok: true, useCases };
}

async function createCheckoutRedirect(params: {
	token: string;
	baseUrl: string;
	useCases: MembershipUseCases;
}): Promise<NextResponse> {
	const inviteToken = asInviteToken(params.token);
	const requestId = getRequestContext()?.requestId;

	const result = await params.useCases.createCheckoutSession({
		token: inviteToken,
		tierId: STANDARD_TIER_ID,
		requestId,
	});

	const redirectValidation = validateExternalRedirectDestination({
		destinationUrl: result.checkoutUrl,
	});
	if (redirectValidation.ok) {
		return NextResponse.redirect(redirectValidation.url);
	}

	logger.error({
		event: "invite.checkout_route.untrusted_destination",
		details: { token: params.token, checkoutUrl: result.checkoutUrl },
	});
	return redirectToInvite({
		baseUrl: params.baseUrl,
		token: params.token,
		errorCode: "untrusted_destination",
	});
}

export function GET(
	request: Request,
	context: RouteContext,
): Promise<NextResponse> {
	return runWithRequestContext(
		{ request, service: "invite_checkout" },
		async () => {
			const { token } = await context.params;
			const baseUrl = getAppUrl();
			const prerequisites = resolveCheckoutPrerequisites(token);
			if (!prerequisites.ok) {
				return redirectToInvite({
					baseUrl,
					token,
					errorCode: prerequisites.errorCode,
				});
			}

			try {
				return await createCheckoutRedirect({
					token,
					baseUrl,
					useCases: prerequisites.useCases,
				});
			} catch (error) {
				logger.error({
					event: "invite.checkout_route.failed",
					error: error instanceof Error ? error.message : String(error),
					details: { token },
				});

				return redirectToInvite({
					baseUrl,
					token,
					errorCode: mapCheckoutRouteErrorCode(error),
				});
			}
		},
	);
}
