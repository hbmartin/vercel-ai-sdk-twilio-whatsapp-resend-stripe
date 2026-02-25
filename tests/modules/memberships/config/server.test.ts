import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const originalEnv = { ...process.env };
const membershipEnvKeys = [
	"NODE_ENV",
	"STRIPE_SECRET_KEY",
	"STRIPE_WEBHOOK_SECRET",
	"STRIPE_CHECKOUT_SESSION_EXPIRY_HOURS",
	"SEND_CHECKOUT_RECEIPT",
	"TWILIO_WHATSAPP_FROM",
	"WHATSAPP_QR_CODE_URL",
	"WHATSAPP_REDIRECT_URL",
	"WHATSAPP_CHECKOUT_QR_CODE_URL",
	"WHATSAPP_CHECKOUT_REDIRECT_URL",
];

function resetMembershipEnv(): void {
	for (const key of membershipEnvKeys) {
		const originalValue = originalEnv[key];
		if (originalValue === undefined) {
			delete process.env[key];
			continue;
		}

		process.env[key] = originalValue;
	}
}

describe("modules/memberships/config/server", () => {
	beforeEach(() => {
		vi.resetModules();
		resetMembershipEnv();
	});

	afterEach(() => {
		resetMembershipEnv();
	});

	it("throws on first access when WhatsApp sender is missing", async () => {
		process.env.STRIPE_SECRET_KEY = "sk_test_123";
		process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
		process.env.WHATSAPP_QR_CODE_URL = "https://example.com/qr.png";
		process.env.WHATSAPP_REDIRECT_URL = "https://example.com/whatsapp";
		delete process.env.TWILIO_WHATSAPP_FROM;

		const { isStripeConfigured } = await import(
			"@/modules/memberships/config/server"
		);
		expect(() => isStripeConfigured()).toThrow(
			"Invalid environment configuration",
		);
	});

	it("returns true from isMembershipConfigured when Stripe and WhatsApp are configured", async () => {
		process.env.STRIPE_SECRET_KEY = "sk_test_123";
		process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
		process.env.TWILIO_WHATSAPP_FROM = "+15555550123";
		process.env.WHATSAPP_QR_CODE_URL = "https://example.com/qr.png";
		process.env.WHATSAPP_REDIRECT_URL = "https://example.com/whatsapp";

		const { getMembershipConfig, isMembershipConfigured } = await import(
			"@/modules/memberships/config/server"
		);

		expect(isMembershipConfigured()).toBe(true);
		expect(getMembershipConfig().whatsappNumber).toBe("+15555550123");
		expect(getMembershipConfig().whatsappQrCodeUrl).toBe(
			"https://example.com/qr.png",
		);
		expect(getMembershipConfig().whatsappRedirectUrl).toBe(
			"https://example.com/whatsapp",
		);
		expect(getMembershipConfig().whatsappCheckoutQrCodeUrl).toBe(
			"https://example.com/qr.png",
		);
		expect(getMembershipConfig().whatsappCheckoutRedirectUrl).toBe(
			"https://example.com/whatsapp",
		);
	});

	it("throws on first access when WhatsApp QR URL is missing", async () => {
		process.env.STRIPE_SECRET_KEY = "sk_test_123";
		process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
		process.env.TWILIO_WHATSAPP_FROM = "+15555550123";
		delete process.env.WHATSAPP_QR_CODE_URL;
		process.env.WHATSAPP_REDIRECT_URL = "https://example.com/whatsapp";

		const { isStripeConfigured } = await import(
			"@/modules/memberships/config/server"
		);
		expect(() => isStripeConfigured()).toThrow(
			"Invalid environment configuration",
		);
	});

	it("throws on first access when WhatsApp redirect URL is missing", async () => {
		process.env.STRIPE_SECRET_KEY = "sk_test_123";
		process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
		process.env.TWILIO_WHATSAPP_FROM = "+15555550123";
		process.env.WHATSAPP_QR_CODE_URL = "https://example.com/qr.png";
		delete process.env.WHATSAPP_REDIRECT_URL;

		const { isStripeConfigured } = await import(
			"@/modules/memberships/config/server"
		);
		expect(() => isStripeConfigured()).toThrow(
			"Invalid environment configuration",
		);
	});

	it("defaults checkoutSessionExpiryHours to 24 when env var is not set", async () => {
		process.env.STRIPE_SECRET_KEY = "sk_test_123";
		process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
		process.env.TWILIO_WHATSAPP_FROM = "+15555550123";
		process.env.WHATSAPP_QR_CODE_URL = "https://example.com/qr.png";
		process.env.WHATSAPP_REDIRECT_URL = "https://example.com/whatsapp";
		delete process.env.STRIPE_CHECKOUT_SESSION_EXPIRY_HOURS;

		const { getMembershipConfig } = await import(
			"@/modules/memberships/config/server"
		);

		expect(getMembershipConfig().checkoutSessionExpiryHours).toBe(24);
	});

	it("defaults sendCheckoutReceipt to false when env var is not set", async () => {
		process.env.STRIPE_SECRET_KEY = "sk_test_123";
		process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
		process.env.TWILIO_WHATSAPP_FROM = "+15555550123";
		process.env.WHATSAPP_QR_CODE_URL = "https://example.com/qr.png";
		process.env.WHATSAPP_REDIRECT_URL = "https://example.com/whatsapp";
		delete process.env.SEND_CHECKOUT_RECEIPT;

		const { getMembershipConfig } = await import(
			"@/modules/memberships/config/server"
		);

		expect(getMembershipConfig().sendCheckoutReceipt).toBe(false);
	});

	it("uses sendCheckoutReceipt from env var when true", async () => {
		process.env.STRIPE_SECRET_KEY = "sk_test_123";
		process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
		process.env.TWILIO_WHATSAPP_FROM = "+15555550123";
		process.env.WHATSAPP_QR_CODE_URL = "https://example.com/qr.png";
		process.env.WHATSAPP_REDIRECT_URL = "https://example.com/whatsapp";
		process.env.SEND_CHECKOUT_RECEIPT = "true";

		const { getMembershipConfig } = await import(
			"@/modules/memberships/config/server"
		);

		expect(getMembershipConfig().sendCheckoutReceipt).toBe(true);
	});

	it("uses checkoutSessionExpiryHours from env var when valid", async () => {
		process.env.STRIPE_SECRET_KEY = "sk_test_123";
		process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
		process.env.TWILIO_WHATSAPP_FROM = "+15555550123";
		process.env.WHATSAPP_QR_CODE_URL = "https://example.com/qr.png";
		process.env.WHATSAPP_REDIRECT_URL = "https://example.com/whatsapp";
		process.env.STRIPE_CHECKOUT_SESSION_EXPIRY_HOURS = "12";

		const { getMembershipConfig } = await import(
			"@/modules/memberships/config/server"
		);

		expect(getMembershipConfig().checkoutSessionExpiryHours).toBe(12);
	});

	it("throws on first access when checkout session expiry env var exceeds Stripe max", async () => {
		process.env.STRIPE_SECRET_KEY = "sk_test_123";
		process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
		process.env.TWILIO_WHATSAPP_FROM = "+15555550123";
		process.env.WHATSAPP_QR_CODE_URL = "https://example.com/qr.png";
		process.env.WHATSAPP_REDIRECT_URL = "https://example.com/whatsapp";
		process.env.STRIPE_CHECKOUT_SESSION_EXPIRY_HOURS = "25";

		const { isStripeConfigured } = await import(
			"@/modules/memberships/config/server"
		);
		expect(() => isStripeConfigured()).toThrow();
	});

	it("uses checkout-specific WhatsApp QR and redirect URLs when configured", async () => {
		process.env.STRIPE_SECRET_KEY = "sk_test_123";
		process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
		process.env.TWILIO_WHATSAPP_FROM = "+15555550123";
		process.env.WHATSAPP_QR_CODE_URL = "https://example.com/qr.png";
		process.env.WHATSAPP_REDIRECT_URL = "https://example.com/whatsapp";
		process.env.WHATSAPP_CHECKOUT_QR_CODE_URL =
			"https://example.com/checkout-qr.png";
		process.env.WHATSAPP_CHECKOUT_REDIRECT_URL =
			"https://example.com/checkout-whatsapp";

		const { getMembershipConfig } = await import(
			"@/modules/memberships/config/server"
		);

		expect(getMembershipConfig().whatsappCheckoutQrCodeUrl).toBe(
			"https://example.com/checkout-qr.png",
		);
		expect(getMembershipConfig().whatsappCheckoutRedirectUrl).toBe(
			"https://example.com/checkout-whatsapp",
		);
	});

	it("rejects non-https WhatsApp QR URL in production on first access", async () => {
		process.env.NODE_ENV = "production";
		process.env.STRIPE_SECRET_KEY = "sk_test_123";
		process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
		process.env.TWILIO_WHATSAPP_FROM = "+15555550123";
		process.env.WHATSAPP_QR_CODE_URL = "http://example.com/qr.png";
		process.env.WHATSAPP_REDIRECT_URL = "https://example.com/whatsapp";

		const { isStripeConfigured } = await import(
			"@/modules/memberships/config/server"
		);
		expect(() => isStripeConfigured()).toThrow(
			"WHATSAPP_QR_CODE_URL must use https:// in production.",
		);
	});

	it("rejects non-https WhatsApp redirect URL in production on first access", async () => {
		process.env.NODE_ENV = "production";
		process.env.STRIPE_SECRET_KEY = "sk_test_123";
		process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
		process.env.TWILIO_WHATSAPP_FROM = "+15555550123";
		process.env.WHATSAPP_QR_CODE_URL = "https://example.com/qr.png";
		process.env.WHATSAPP_REDIRECT_URL = "http://example.com/whatsapp";

		const { isStripeConfigured } = await import(
			"@/modules/memberships/config/server"
		);
		expect(() => isStripeConfigured()).toThrow(
			"WHATSAPP_REDIRECT_URL must use https:// in production.",
		);
	});

	it("rejects non-https checkout WhatsApp QR URL in production on first access", async () => {
		process.env.NODE_ENV = "production";
		process.env.STRIPE_SECRET_KEY = "sk_test_123";
		process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
		process.env.TWILIO_WHATSAPP_FROM = "+15555550123";
		process.env.WHATSAPP_QR_CODE_URL = "https://example.com/qr.png";
		process.env.WHATSAPP_REDIRECT_URL = "https://example.com/whatsapp";
		process.env.WHATSAPP_CHECKOUT_QR_CODE_URL =
			"http://example.com/checkout-qr.png";

		const { isStripeConfigured } = await import(
			"@/modules/memberships/config/server"
		);
		expect(() => isStripeConfigured()).toThrow(
			"WHATSAPP_CHECKOUT_QR_CODE_URL must use https:// in production.",
		);
	});

	it("rejects non-https checkout WhatsApp redirect URL in production on first access", async () => {
		process.env.NODE_ENV = "production";
		process.env.STRIPE_SECRET_KEY = "sk_test_123";
		process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";
		process.env.TWILIO_WHATSAPP_FROM = "+15555550123";
		process.env.WHATSAPP_QR_CODE_URL = "https://example.com/qr.png";
		process.env.WHATSAPP_REDIRECT_URL = "https://example.com/whatsapp";
		process.env.WHATSAPP_CHECKOUT_REDIRECT_URL =
			"http://example.com/checkout-whatsapp";

		const { isStripeConfigured } = await import(
			"@/modules/memberships/config/server"
		);
		expect(() => isStripeConfigured()).toThrow(
			"WHATSAPP_CHECKOUT_REDIRECT_URL must use https:// in production.",
		);
	});
});
