import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/whatsapp/config/server", () => {
	beforeEach(() => {
		vi.resetModules();
		process.env["NODE_ENV"] = "test";
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	describe("getTwilioConfig", () => {
		it("does not throw when credentials are missing in test mode", async () => {
			delete process.env["TWILIO_ACCOUNT_SID"];
			delete process.env["TWILIO_AUTH_TOKEN"];
			process.env["TWILIO_WHATSAPP_WEBHOOK_URL"] =
				"https://example.com/webhook";
			process.env["TWILIO_WHATSAPP_FROM"] = "+1234567890";
			process.env["TWILIO_MESSAGING_SERVICE_SID"] = "MG123";

			const { getTwilioConfig } = await import("@/modules/whatsapp/config");
			const config = getTwilioConfig();

			expect(config.accountSid).toBe("");
			expect(config.authToken).toBe("");
		});

		it("returns config when all required vars are set", async () => {
			process.env["TWILIO_ACCOUNT_SID"] = "AC123";
			process.env["TWILIO_AUTH_TOKEN"] = "token123";
			process.env["TWILIO_WHATSAPP_WEBHOOK_URL"] =
				"https://example.com/webhook";
			process.env["TWILIO_WHATSAPP_FROM"] = "+1234567890";
			process.env["TWILIO_MESSAGING_SERVICE_SID"] = "MG123";

			const { getTwilioConfig } = await import("@/modules/whatsapp/config");
			const config = getTwilioConfig();

			expect(config.accountSid).toBe("AC123");
			expect(config.authToken).toBe("token123");
			expect(config.whatsappWebhookUrl).toBe(
				"https://example.com/webhook#rc=5",
			);
			expect(config.messagingServiceSid).toBe("MG123");
			expect(config.whatsappFrom).toBe("+1234567890");
			expect(config.hasSender).toBe(true);
		});

		it("returns cached config on subsequent calls", async () => {
			process.env["TWILIO_ACCOUNT_SID"] = "AC123";
			process.env["TWILIO_AUTH_TOKEN"] = "token123";
			process.env["TWILIO_WHATSAPP_WEBHOOK_URL"] =
				"https://example.com/webhook";
			process.env["TWILIO_WHATSAPP_FROM"] = "+1234567890";
			process.env["TWILIO_MESSAGING_SERVICE_SID"] = "MG123";

			const { getTwilioConfig } = await import("@/modules/whatsapp/config");
			const config1 = getTwilioConfig();
			const config2 = getTwilioConfig();

			expect(config1).toBe(config2);
		});

		it("parses whatsappFrom as E164PhoneNumber", async () => {
			process.env["TWILIO_ACCOUNT_SID"] = "AC123";
			process.env["TWILIO_AUTH_TOKEN"] = "token123";
			process.env["TWILIO_WHATSAPP_WEBHOOK_URL"] =
				"https://example.com/webhook";
			process.env["TWILIO_WHATSAPP_FROM"] = "+1234567890";

			const { getTwilioConfig } = await import("@/modules/whatsapp/config");
			const config = getTwilioConfig();

			expect(config.hasSender).toBe(true);
			expect(config.whatsappFrom).toBe("+1234567890");
		});

		it("sets optional fields to null when not provided", async () => {
			process.env["TWILIO_ACCOUNT_SID"] = "AC123";
			process.env["TWILIO_AUTH_TOKEN"] = "token123";
			process.env["TWILIO_WHATSAPP_WEBHOOK_URL"] =
				"https://example.com/webhook";
			process.env["TWILIO_WHATSAPP_FROM"] = "+1234567890";
			delete process.env["TWILIO_MESSAGING_SERVICE_SID"];
			delete process.env["TWILIO_CONVERSATIONS_AGENT_IDENTITY"];
			delete process.env["TWILIO_WHATSAPP_BUTTONS_CONTENT_SID"];

			const { getTwilioConfig } = await import("@/modules/whatsapp/config");
			const config = getTwilioConfig();

			expect(config.messagingServiceSid).toBeNull();
			expect(config.whatsappButtonsContentSid).toBeNull();
		});

		describe("status callback URL derivation", () => {
			it("uses explicit TWILIO_WHATSAPP_STATUS_CALLBACK_URL when set", async () => {
				process.env["TWILIO_ACCOUNT_SID"] = "AC123";
				process.env["TWILIO_AUTH_TOKEN"] = "token123";
				process.env["TWILIO_WHATSAPP_WEBHOOK_URL"] =
					"https://example.com/api/whatsapp";
				process.env["TWILIO_WHATSAPP_STATUS_CALLBACK_URL"] =
					"https://custom.example.com/status";
				process.env["TWILIO_WHATSAPP_FROM"] = "+1234567890";
				process.env["TWILIO_MESSAGING_SERVICE_SID"] = "MG123";

				const { getTwilioConfig } = await import("@/modules/whatsapp/config");
				const config = getTwilioConfig();

				expect(config.statusCallbackUrl).toBe(
					"https://custom.example.com/status#rc=5",
				);
			});

			it("derives status callback URL from webhook URL when not explicitly set", async () => {
				process.env["TWILIO_ACCOUNT_SID"] = "AC123";
				process.env["TWILIO_AUTH_TOKEN"] = "token123";
				process.env["TWILIO_WHATSAPP_WEBHOOK_URL"] =
					"https://example.com/api/whatsapp";
				delete process.env["TWILIO_WHATSAPP_STATUS_CALLBACK_URL"];
				process.env["TWILIO_WHATSAPP_FROM"] = "+1234567890";
				process.env["TWILIO_MESSAGING_SERVICE_SID"] = "MG123";

				const { getTwilioConfig } = await import("@/modules/whatsapp/config");
				const config = getTwilioConfig();

				expect(config.statusCallbackUrl).toBe(
					"https://example.com/api/whatsapp/status#rc=5",
				);
			});

			it("handles webhook URL with trailing slash", async () => {
				process.env["TWILIO_ACCOUNT_SID"] = "AC123";
				process.env["TWILIO_AUTH_TOKEN"] = "token123";
				process.env["TWILIO_WHATSAPP_WEBHOOK_URL"] =
					"https://example.com/api/whatsapp/";
				delete process.env["TWILIO_WHATSAPP_STATUS_CALLBACK_URL"];
				process.env["TWILIO_WHATSAPP_FROM"] = "+1234567890";
				process.env["TWILIO_MESSAGING_SERVICE_SID"] = "MG123";

				const { getTwilioConfig } = await import("@/modules/whatsapp/config");
				const config = getTwilioConfig();

				expect(config.statusCallbackUrl).toBe(
					"https://example.com/api/whatsapp/status#rc=5",
				);
			});

			it("derives status callback URL from Vercel-derived webhook URL", async () => {
				process.env["TWILIO_ACCOUNT_SID"] = "AC123";
				process.env["TWILIO_AUTH_TOKEN"] = "token123";
				delete process.env["TWILIO_WHATSAPP_WEBHOOK_URL"];
				delete process.env["TWILIO_WHATSAPP_STATUS_CALLBACK_URL"];
				process.env["TWILIO_WHATSAPP_FROM"] = "+1234567890";
				process.env["TWILIO_MESSAGING_SERVICE_SID"] = "MG123";
				process.env["VERCEL_PROJECT_PRODUCTION_URL"] = "myapp.vercel.app";

				const { getTwilioConfig } = await import("@/modules/whatsapp/config");
				const config = getTwilioConfig();

				expect(config.whatsappWebhookUrl).toBe(
					"https://myapp.vercel.app/api/whatsapp#rc=5",
				);
				expect(config.statusCallbackUrl).toBe(
					"https://myapp.vercel.app/api/whatsapp/status#rc=5",
				);
			});
		});

		it("rejects non-https webhook URL in production", async () => {
			process.env["NODE_ENV"] = "production";
			process.env["TWILIO_ACCOUNT_SID"] = "AC123";
			process.env["TWILIO_AUTH_TOKEN"] = "token123";
			process.env["TWILIO_WHATSAPP_WEBHOOK_URL"] = "http://example.com/webhook";
			process.env["TWILIO_WHATSAPP_FROM"] = "+1234567890";

			const { getTwilioConfig } = await import("@/modules/whatsapp/config");

			expect(() => getTwilioConfig()).toThrow(
				"TWILIO_WHATSAPP_WEBHOOK_URL must use https:// in production.",
			);
		});

		it("rejects non-https status callback URL in production", async () => {
			process.env["NODE_ENV"] = "production";
			process.env["TWILIO_ACCOUNT_SID"] = "AC123";
			process.env["TWILIO_AUTH_TOKEN"] = "token123";
			process.env["TWILIO_WHATSAPP_WEBHOOK_URL"] =
				"https://example.com/webhook";
			process.env["TWILIO_WHATSAPP_STATUS_CALLBACK_URL"] =
				"http://example.com/status";
			process.env["TWILIO_WHATSAPP_FROM"] = "+1234567890";

			const { getTwilioConfig } = await import("@/modules/whatsapp/config");

			expect(() => getTwilioConfig()).toThrow(
				"TWILIO_WHATSAPP_STATUS_CALLBACK_URL must use https:// in production.",
			);
		});
	});
});
