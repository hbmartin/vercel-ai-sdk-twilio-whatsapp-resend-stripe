"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getMembershipUseCasesIfConfigured } from "@/app/composition/memberships";
import { validateExternalRedirectDestination } from "@/modules/kernel/config/redirect-policy";
import { createLogger } from "@/modules/kernel/observability";
import { asInviteToken, asMembershipTierId } from "@/modules/memberships";
import { isStripeConfigured } from "@/modules/memberships/config/server";
import type { InvitePageData } from "./types";

interface StartCheckoutParams {
	token: string;
	tierId: string;
}

interface StartCheckoutResult {
	error?: string;
}

const inviteFetchSchema = z.object({
	token: z.string().min(32),
});

const logger = createLogger("invite-actions");

interface CheckoutErrorMapping {
	event: string;
	message: string;
	level: "warn" | "error";
}

const checkoutErrorMappings: Record<string, CheckoutErrorMapping> = {
	InviteNotFoundError: {
		event: "invite.checkout.not_found",
		message: "Invalid invite link",
		level: "warn",
	},
	InviteExpiredError: {
		event: "invite.checkout.expired",
		message: "This invite has expired",
		level: "warn",
	},
	InviteRevokedError: {
		event: "invite.checkout.revoked",
		message: "This invite has been revoked",
		level: "warn",
	},
	InviteAlreadyUsedError: {
		event: "invite.checkout.already_used",
		message: "This invite has already been used",
		level: "warn",
	},
	ActiveSubscriptionExistsError: {
		event: "invite.checkout.active_subscription_exists",
		message: "An active subscription already exists for this email.",
		level: "warn",
	},
	InvalidTierError: {
		event: "invite.checkout.invalid_tier",
		message: "Invalid membership tier selected",
		level: "warn",
	},
	InviteCheckoutSessionExistsError: {
		event: "invite.checkout.session_exists",
		message:
			"A checkout session is already in progress. Please complete or cancel the existing checkout.",
		level: "warn",
	},
	InvalidEmailError: {
		event: "invite.checkout.invalid_email",
		message: "The email address for this invite is invalid.",
		level: "error",
	},
	InviteStripeSessionUpdateError: {
		event: "invite.checkout.stripe_session_update_failed",
		message: "An error occurred. Please try again.",
		level: "error",
	},
	StripeCheckoutSessionUrlMissingError: {
		event: "invite.checkout.stripe_session_url_missing",
		message: "An error occurred. Please try again.",
		level: "error",
	},
};

function mapCheckoutErrorToResponse(
	error: unknown,
	params: StartCheckoutParams,
): StartCheckoutResult | null {
	if (!(error instanceof Error)) {
		return null;
	}

	const mapping = checkoutErrorMappings[error.name];
	if (!mapping) {
		return null;
	}

	const details: Record<string, unknown> = { token: params.token };
	if (error.name === "InvalidTierError") {
		details["tierId"] = params.tierId;
	}
	if ("details" in error && error.details) {
		Object.assign(details, error.details);
	}

	if (mapping.level === "warn") {
		logger.warn({ event: mapping.event, details });
	} else {
		logger.error({ event: mapping.event, details });
	}

	return { error: mapping.message };
}

type InviteErrorType = InvitePageData.ServerResult & { status: "error" };

const inviteErrorMappings: Record<string, InviteErrorType> = {
	InviteNotFoundError: {
		status: "error",
		errorType: "not_found",
		errorMessage: "This invite link is invalid.",
	},
	InviteExpiredError: {
		status: "error",
		errorType: "expired",
		errorMessage: "This invite link has expired.",
	},
	InviteRevokedError: {
		status: "error",
		errorType: "revoked",
		errorMessage: "This invite link has been revoked.",
	},
	InviteAlreadyUsedError: {
		status: "error",
		errorType: "already_used",
		errorMessage: "This invite link has already been used.",
	},
	UserAlreadyExistsError: {
		status: "error",
		errorType: "user_exists",
		errorMessage: "A user with this email already exists.",
	},
	ActiveSubscriptionExistsError: {
		status: "error",
		errorType: "active_subscription",
		errorMessage: "An active subscription already exists for this email.",
	},
};

function mapFetchInviteError(error: unknown): InvitePageData.ServerResult {
	if (error instanceof Error) {
		const mapped = inviteErrorMappings[error.name];
		if (mapped) {
			return mapped;
		}
	}

	logger.error({
		event: "invite.validation.failed",
		error: error instanceof Error ? error.message : String(error),
		exception: error,
	});

	return {
		status: "error",
		errorType: "unknown",
		errorMessage: "An unexpected error occurred. Please try again later.",
	};
}

export async function fetchInviteData(
	params: InvitePageData.FetchParams,
): Promise<InvitePageData.ServerResult> {
	const parsed = inviteFetchSchema.safeParse(params);
	if (!parsed.success) {
		return {
			status: "error",
			errorType: "not_found",
			errorMessage: "This invite link is invalid.",
		};
	}

	if (!isStripeConfigured()) {
		return {
			status: "error",
			errorType: "not_configured",
			errorMessage: "Membership system is not configured",
		};
	}

	const useCases = getMembershipUseCasesIfConfigured();
	if (!useCases) {
		return {
			status: "error",
			errorType: "not_configured",
			errorMessage: "Membership system is not configured",
		};
	}

	try {
		const inviteToken = asInviteToken(parsed.data.token);
		const result = await useCases.validateInvite({ token: inviteToken });
		return {
			status: "success",
			inviteName: result.invite.name,
			tiers: result.availableTiers,
		};
	} catch (error) {
		return mapFetchInviteError(error);
	}
}

export async function startCheckout(
	params: StartCheckoutParams,
): Promise<StartCheckoutResult> {
	const useCases = getMembershipUseCasesIfConfigured();
	if (!useCases) {
		return { error: "Membership system is not configured" };
	}

	let checkoutUrl: string;

	try {
		const inviteToken = asInviteToken(params.token);
		const tierId = asMembershipTierId(params.tierId);

		const result = await useCases.createCheckoutSession({
			token: inviteToken,
			tierId,
		});
		checkoutUrl = result.checkoutUrl;
	} catch (error) {
		const mappedResponse = mapCheckoutErrorToResponse(error, params);
		if (mappedResponse) {
			return mappedResponse;
		}

		logger.error({
			event: "invite.checkout.unexpected_error",
			error: error instanceof Error ? error.message : String(error),
			exception: error,
			details: {
				token: params.token,
				tierId: params.tierId,
				errorName: error instanceof Error ? error.name : "unknown",
			},
		});

		return { error: "An error occurred. Please try again." };
	}

	const redirectValidation = validateExternalRedirectDestination({
		destinationUrl: checkoutUrl,
	});
	if (!redirectValidation.ok) {
		logger.error({
			event: "invite.checkout.untrusted_destination",
			details: {
				token: params.token,
				tierId: params.tierId,
				checkoutUrl,
			},
		});
		return { error: "An error occurred. Please try again." };
	}

	redirect(redirectValidation.url);
}
