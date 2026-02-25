"use server";

import { after } from "next/server";
import { getMembershipUseCasesIfConfigured } from "@/app/composition/memberships";
import { IdValidationError } from "@/modules/kernel/domain";
import {
	bindRequestContext,
	createLogger,
} from "@/modules/kernel/observability";
import {
	CheckoutSessionNotFoundError,
	type GetWelcomePageData,
} from "@/modules/memberships";
import { isStripeConfigured } from "@/modules/memberships/config/server";
import { maskEmail, maskPhone } from "./masking";
import type { WelcomePageData } from "./types";

const logger = createLogger("welcome-actions");
const STRIPE_CHECKOUT_SESSION_ID_TYPE = "StripeCheckoutSessionId";

function toReadyData(
	data: GetWelcomePageData.WelcomePageData,
): WelcomePageData.ReadyData {
	return {
		userName: data.userName,
		userEmail: maskEmail(data.userEmail),
		userPhone: maskPhone(data.userPhone),
		tierName: data.tierName,
		tierBenefits: data.tierBenefits,
		renewalDate: data.renewalDate ? data.renewalDate.toISOString() : null,
		trialEndDate: data.trialEndDate ? data.trialEndDate.toISOString() : null,
		receiptUrl: data.receiptUrl,
		whatsappQrImageUrl: data.whatsappQrImageUrl,
		whatsappUrl: data.whatsappUrl,
	};
}

function mapWelcomeResult(
	result: GetWelcomePageData.Result,
): WelcomePageData.ServerResult {
	if (result.status === "processing") {
		return { status: "processing" };
	}
	if (result.status === "error") {
		return {
			status: "error",
			errorType: "subscription_failed",
			errorMessage: "We encountered an error processing your membership.",
		};
	}
	return {
		status: "ready",
		data: toReadyData(result.data),
	};
}

export async function fetchWelcomeData(
	params: WelcomePageData.FetchParams,
): Promise<WelcomePageData.ServerResult> {
	if (params.sessionId.length === 0) {
		return { status: "not_found" };
	}

	if (!isStripeConfigured()) {
		return { status: "not_configured" };
	}

	const useCases = getMembershipUseCasesIfConfigured();
	if (!useCases) {
		return { status: "not_configured" };
	}

	try {
		const runInBackground = bindRequestContext();
		const result = await useCases.getWelcomePageData({
			sessionId: params.sessionId,
			deferSync: (fn) => {
				after(() => runInBackground(fn));
			},
		});

		return mapWelcomeResult(result);
	} catch (error) {
		const isStripeCheckoutSessionIdValidationError =
			error instanceof IdValidationError &&
			error.details?.["typeName"] === STRIPE_CHECKOUT_SESSION_ID_TYPE;

		if (
			error instanceof CheckoutSessionNotFoundError ||
			isStripeCheckoutSessionIdValidationError
		) {
			return { status: "not_found" };
		}

		logger.error({
			event: "welcome.fetch.failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error,
		});

		return {
			status: "error",
			errorType: "unknown",
			errorMessage: "We encountered an error processing your membership.",
		};
	}
}
