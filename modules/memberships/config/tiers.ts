import "server-only";

import Stripe from "stripe";
import { z } from "zod";
import { brandName } from "@/modules/branding";
import { createLogger } from "@/modules/kernel/observability";
import type { MembershipTier } from "../domain";
import { asMembershipTierId, type MembershipTierId } from "../domain";
import { getMembershipConfig, getStripeConfig } from "./server";

export const STANDARD_TIER_ID = asMembershipTierId("standard");
const PREMIUM_TIER_ID = asMembershipTierId("premium");
const DEFAULT_DISPLAY_PRICE = "Pricing unavailable";

const logger = createLogger("memberships.tiers");

const stripePriceSchema = z.object({
	id: z.string().min(1),
	unit_amount: z.number().int().nonnegative().nullable(),
	currency: z.string().min(1),
});

type StripePriceSnapshot = z.infer<typeof stripePriceSchema>;

const displayPriceCache = new Map<string, string>();
let displayPriceLoadPromise: Promise<void> | undefined;

function createTiers(): Map<MembershipTierId, MembershipTier> {
	const stripeConfig = getStripeConfig();
	const membershipConfig = getMembershipConfig();

	const tiers = new Map<MembershipTierId, MembershipTier>();

	if (stripeConfig?.priceIdStandard) {
		tiers.set(STANDARD_TIER_ID, {
			id: STANDARD_TIER_ID,
			name: brandName ? `${brandName} Standard` : "Standard",
			displayPrice: DEFAULT_DISPLAY_PRICE,
			billingPeriod: "annual",
			trialDays: membershipConfig.trialDays,
			benefits: [
				"Full network access",
				"Curated introductions",
				"Exclusive event invitations",
				"Small group dinners",
			],
			stripePriceId: stripeConfig.priceIdStandard,
		});
	}

	if (stripeConfig?.priceIdPremium) {
		tiers.set(PREMIUM_TIER_ID, {
			id: PREMIUM_TIER_ID,
			name: brandName ? `${brandName} Premium` : "Premium",
			displayPrice: DEFAULT_DISPLAY_PRICE,
			billingPeriod: "annual",
			trialDays: membershipConfig.trialDays,
			benefits: [
				"Everything in Standard",
				"Daily curated introductions",
				"VIP event access",
				"Personal concierge",
				"Investment deal flow",
			],
			stripePriceId: stripeConfig.priceIdPremium,
		});
	}

	return tiers;
}

function formatStripeDisplayPrice(params: {
	price: StripePriceSnapshot;
	billingPeriod: MembershipTier["billingPeriod"];
}): string | null {
	const { price, billingPeriod } = params;

	if (price.unit_amount === null) {
		return null;
	}

	try {
		const resolvedOptions = new Intl.NumberFormat("en-US", {
			style: "currency",
			currency: price.currency,
		}).resolvedOptions();
		const fractionDigits = resolvedOptions.maximumFractionDigits ?? 2;
		const majorAmount = price.unit_amount / 10 ** fractionDigits;
		const formattedAmount = new Intl.NumberFormat("en-US", {
			style: "currency",
			currency: price.currency,
			minimumFractionDigits: 0,
			maximumFractionDigits: fractionDigits,
		}).format(majorAmount);
		const billingSuffix = billingPeriod === "annual" ? "year" : "month";

		return `${formattedAmount}/${billingSuffix}`;
	} catch (error) {
		logger.error({
			event: "memberships.tiers.price_format_failed",
			error: error instanceof Error ? error.message : String(error),
			details: {
				currency: price.currency,
				unitAmount: price.unit_amount,
			},
		});
		return null;
	}
}

function setDefaultDisplayPrices(tiers: MembershipTier[]): void {
	for (const tier of tiers) {
		displayPriceCache.set(tier.stripePriceId, DEFAULT_DISPLAY_PRICE);
	}
}

interface LoadTierDisplayPriceParams {
	tier: MembershipTier;
	stripe: Stripe;
}

async function loadTierDisplayPrice(
	params: LoadTierDisplayPriceParams,
): Promise<void> {
	const { tier, stripe } = params;

	if (displayPriceCache.has(tier.stripePriceId)) {
		return;
	}

	try {
		const price = await stripe.prices.retrieve(tier.stripePriceId);
		const parsed = stripePriceSchema.safeParse(price);
		if (!parsed.success) {
			logger.error({
				event: "memberships.tiers.price_parse_failed",
				error: parsed.error.message,
				details: { stripePriceId: tier.stripePriceId },
			});
			displayPriceCache.set(tier.stripePriceId, DEFAULT_DISPLAY_PRICE);
			return;
		}

		const formatted = formatStripeDisplayPrice({
			price: parsed.data,
			billingPeriod: tier.billingPeriod,
		});

		displayPriceCache.set(
			tier.stripePriceId,
			formatted ?? DEFAULT_DISPLAY_PRICE,
		);
	} catch (error) {
		logger.error({
			event: "memberships.tiers.price_fetch_failed",
			error: error instanceof Error ? error.message : String(error),
			details: { stripePriceId: tier.stripePriceId },
		});
		displayPriceCache.set(tier.stripePriceId, DEFAULT_DISPLAY_PRICE);
	}
}

function loadStripeDisplayPrices(): Promise<void> {
	if (displayPriceLoadPromise !== undefined) {
		return displayPriceLoadPromise;
	}

	displayPriceLoadPromise = (async () => {
		const tiers = Array.from(getTiers().values());
		try {
			if (tiers.length === 0) {
				return;
			}

			const stripeConfig = getStripeConfig();
			if (!stripeConfig?.secretKey) {
				setDefaultDisplayPrices(tiers);
				return;
			}

			const stripe = new Stripe(stripeConfig.secretKey, {
				apiVersion: "2026-02-25.clover",
			});

			await Promise.all(
				tiers.map((tier) => loadTierDisplayPrice({ tier, stripe })),
			);
		} catch (error) {
			logger.error({
				event: "memberships.tiers.price_load_failed",
				error: error instanceof Error ? error.message : String(error),
			});
			setDefaultDisplayPrices(tiers);
		}
	})();

	return displayPriceLoadPromise;
}

let cachedTiers: Map<MembershipTierId, MembershipTier> | null = null;

export function getTiers(): Map<MembershipTierId, MembershipTier> {
	if (!cachedTiers) {
		cachedTiers = createTiers();
	}
	return cachedTiers;
}

function withDisplayPrice(tier: MembershipTier): MembershipTier {
	return {
		...tier,
		displayPrice:
			displayPriceCache.get(tier.stripePriceId) ?? DEFAULT_DISPLAY_PRICE,
	};
}

export async function getTierById(
	tierId: MembershipTierId,
): Promise<MembershipTier | null> {
	try {
		await loadStripeDisplayPrices();
	} catch (error) {
		logger.error({
			event: "memberships.tiers.price_load_unhandled",
			error: error instanceof Error ? error.message : String(error),
		});
	}
	const tier = getTiers().get(tierId);
	return tier ? withDisplayPrice(tier) : null;
}

export async function getAvailableTiers(): Promise<MembershipTier[]> {
	try {
		await loadStripeDisplayPrices();
	} catch (error) {
		logger.error({
			event: "memberships.tiers.price_load_unhandled",
			error: error instanceof Error ? error.message : String(error),
		});
	}
	return Array.from(getTiers().values(), (tier) => withDisplayPrice(tier));
}
