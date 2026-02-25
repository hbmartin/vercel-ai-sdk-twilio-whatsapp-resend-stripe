import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const retrievePrice = vi.fn();

class StripeMock {
	prices: { retrieve: typeof retrievePrice };

	constructor() {
		this.prices = { retrieve: retrievePrice };
	}
}

vi.mock("stripe", () => ({
	default: StripeMock,
}));

const originalEnv = { ...process.env };
const stripeEnvKeys = [
	"STRIPE_SECRET_KEY",
	"STRIPE_WEBHOOK_SECRET",
	"STRIPE_PUBLISHABLE_KEY",
	"STRIPE_PRICE_ID_STANDARD",
	"STRIPE_PRICE_ID_PREMIUM",
	"TWILIO_WHATSAPP_FROM",
	"WHATSAPP_QR_CODE_URL",
	"WHATSAPP_REDIRECT_URL",
];

const resetEnv = () => {
	for (const key of stripeEnvKeys) {
		if (originalEnv[key] === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = originalEnv[key];
		}
	}
};

const setStripeEnv = () => {
	process.env.STRIPE_SECRET_KEY = "sk_test_123";
	process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
	process.env.STRIPE_PRICE_ID_STANDARD = "price_standard";
	process.env.STRIPE_PRICE_ID_PREMIUM = "price_premium";
	process.env.TWILIO_WHATSAPP_FROM = "+15555550123";
	process.env.WHATSAPP_QR_CODE_URL = "https://example.com/qr.png";
	process.env.WHATSAPP_REDIRECT_URL = "https://example.com/whatsapp";
};

describe("membership tier pricing", () => {
	beforeEach(() => {
		retrievePrice.mockReset();
		vi.resetModules();
		resetEnv();
		setStripeEnv();
	});

	afterEach(() => {
		resetEnv();
	});

	it("derives displayPrice from Stripe prices and caches the result", async () => {
		retrievePrice.mockImplementation(async (priceId: string) => {
			if (priceId === "price_standard") {
				return { id: priceId, unit_amount: 100_000, currency: "usd" };
			}
			if (priceId === "price_premium") {
				return { id: priceId, unit_amount: 250_000, currency: "usd" };
			}
			return Promise.reject("unexpected price id");
		});

		const { getAvailableTiers } = await import(
			"@/modules/memberships/config/tiers"
		);

		const tiers = await getAvailableTiers();

		expect(tiers.map((tier) => tier.displayPrice)).toEqual([
			"$1,000/year",
			"$2,500/year",
		]);
		expect(retrievePrice).toHaveBeenCalledTimes(2);

		const tiersAgain = await getAvailableTiers();

		expect(tiersAgain.map((tier) => tier.displayPrice)).toEqual([
			"$1,000/year",
			"$2,500/year",
		]);
		expect(retrievePrice).toHaveBeenCalledTimes(2);
	});

	it("awaits Stripe pricing before returning a tier by id", async () => {
		retrievePrice.mockImplementation(async (priceId: string) => {
			if (priceId === "price_standard") {
				return { id: priceId, unit_amount: 100_000, currency: "usd" };
			}
			if (priceId === "price_premium") {
				return { id: priceId, unit_amount: 250_000, currency: "usd" };
			}
			return Promise.reject("unexpected price id");
		});

		const { getTierById } = await import("@/modules/memberships/config/tiers");
		const { asMembershipTierId } = await import(
			"@/modules/memberships/domain/ids"
		);

		const tier = await getTierById(asMembershipTierId("standard"));

		expect(tier?.displayPrice).toBe("$1,000/year");
		expect(retrievePrice).toHaveBeenCalledTimes(2);
	});

	it("falls back when Stripe price retrieval fails", async () => {
		retrievePrice.mockRejectedValue("stripe unavailable");

		const { getAvailableTiers } = await import(
			"@/modules/memberships/config/tiers"
		);

		const tiers = await getAvailableTiers();

		expect(
			tiers.every((tier) => tier.displayPrice === "Pricing unavailable"),
		).toBe(true);
	});

	it("returns null for unknown tier ID", async () => {
		retrievePrice.mockResolvedValue({
			id: "price_standard",
			unit_amount: 100_000,
			currency: "usd",
		});

		const { getTierById } = await import("@/modules/memberships/config/tiers");
		const { asMembershipTierId } = await import(
			"@/modules/memberships/domain/ids"
		);

		const tier = await getTierById(asMembershipTierId("unknown_tier"));

		expect(tier).toBeNull();
	});

	it("falls back when price has null unit_amount", async () => {
		retrievePrice.mockImplementation(async (priceId: string) => {
			if (priceId === "price_standard") {
				return { id: priceId, unit_amount: null, currency: "usd" };
			}
			if (priceId === "price_premium") {
				return { id: priceId, unit_amount: 250_000, currency: "usd" };
			}
			return Promise.reject("unexpected price id");
		});

		const { getAvailableTiers } = await import(
			"@/modules/memberships/config/tiers"
		);

		const tiers = await getAvailableTiers();

		expect(tiers.find((t) => t.id === "standard")?.displayPrice).toBe(
			"Pricing unavailable",
		);
		expect(tiers.find((t) => t.id === "premium")?.displayPrice).toBe(
			"$2,500/year",
		);
	});

	it("falls back when price fails schema validation", async () => {
		retrievePrice.mockImplementation(async (priceId: string) => {
			if (priceId === "price_standard") {
				return { id: priceId, unit_amount: 100_000, currency: "usd" };
			}
			if (priceId === "price_premium") {
				return { id: "", unit_amount: 250_000, currency: "usd" };
			}
			return Promise.reject("unexpected price id");
		});

		const { getAvailableTiers } = await import(
			"@/modules/memberships/config/tiers"
		);

		const tiers = await getAvailableTiers();

		expect(tiers.find((t) => t.id === "standard")?.displayPrice).toBe(
			"$1,000/year",
		);
		expect(tiers.find((t) => t.id === "premium")?.displayPrice).toBe(
			"Pricing unavailable",
		);
	});

	it("returns empty array when no tiers are configured", async () => {
		delete process.env.STRIPE_PRICE_ID_STANDARD;
		delete process.env.STRIPE_PRICE_ID_PREMIUM;

		const { getAvailableTiers } = await import(
			"@/modules/memberships/config/tiers"
		);

		const tiers = await getAvailableTiers();

		expect(tiers).toEqual([]);
		expect(retrievePrice).not.toHaveBeenCalled();
	});

	it("returns only standard tier when premium is not configured", async () => {
		delete process.env.STRIPE_PRICE_ID_PREMIUM;
		retrievePrice.mockResolvedValue({
			id: "price_standard",
			unit_amount: 100_000,
			currency: "usd",
		});

		const { getAvailableTiers } = await import(
			"@/modules/memberships/config/tiers"
		);

		const tiers = await getAvailableTiers();

		expect(tiers.length).toBe(1);
		expect(tiers[0]?.id).toBe("standard");
		expect(tiers[0]?.displayPrice).toBe("$1,000/year");
	});

	it("returns no tiers when Stripe secret key is missing", async () => {
		delete process.env.STRIPE_SECRET_KEY;

		const { getAvailableTiers } = await import(
			"@/modules/memberships/config/tiers"
		);

		const tiers = await getAvailableTiers();

		expect(tiers).toEqual([]);
		expect(retrievePrice).not.toHaveBeenCalled();
	});

	it("coalesces concurrent calls to loadStripeDisplayPrices", async () => {
		retrievePrice.mockImplementation(async (priceId: string) => {
			await new Promise((resolve) => setTimeout(resolve, 10));
			if (priceId === "price_standard") {
				return { id: priceId, unit_amount: 100_000, currency: "usd" };
			}
			if (priceId === "price_premium") {
				return { id: priceId, unit_amount: 250_000, currency: "usd" };
			}
			return Promise.reject("unexpected price id");
		});

		const { getAvailableTiers } = await import(
			"@/modules/memberships/config/tiers"
		);

		const [tiers1, tiers2] = await Promise.all([
			getAvailableTiers(),
			getAvailableTiers(),
		]);

		expect(retrievePrice).toHaveBeenCalledTimes(2);
		expect(tiers1.map((t) => t.displayPrice)).toEqual([
			"$1,000/year",
			"$2,500/year",
		]);
		expect(tiers2.map((t) => t.displayPrice)).toEqual([
			"$1,000/year",
			"$2,500/year",
		]);
	});

	it("formats prices in non-USD currencies correctly", async () => {
		retrievePrice.mockImplementation(async (priceId: string) => {
			if (priceId === "price_standard") {
				return { id: priceId, unit_amount: 100_000, currency: "eur" };
			}
			if (priceId === "price_premium") {
				return { id: priceId, unit_amount: 25_000, currency: "jpy" };
			}
			return Promise.reject("unexpected price id");
		});

		const { getAvailableTiers } = await import(
			"@/modules/memberships/config/tiers"
		);

		const tiers = await getAvailableTiers();

		expect(tiers.find((t) => t.id === "standard")?.displayPrice).toBe(
			"€1,000/year",
		);
		expect(tiers.find((t) => t.id === "premium")?.displayPrice).toBe(
			"¥25,000/year",
		);
	});
});
