import { beforeEach, describe, expect, it, vi } from "vitest";
import { asMessageSid } from "@/modules/kernel/domain/ids";
import { toE164PhoneNumber } from "@/modules/kernel/domain/phone";
import type { ContentTemplatePort } from "@/modules/whatsapp/application/ports/content-template-port";
import { createSendTemplateMessage } from "@/modules/whatsapp/application/use-cases/send-template-message";
import type { TwilioConfig } from "@/modules/whatsapp/config";
import type { ContentSid, Template } from "@/modules/whatsapp/domain/template";
import {
	TemplateNotApprovedError,
	TemplateNotFoundError,
	TemplateVariableMappingError,
} from "@/modules/whatsapp/domain/template-errors";
import { toWhatsAppNumber } from "@/modules/whatsapp/domain/whatsapp-utils";

const buildTemplatePort = (
	overrides: Partial<ContentTemplatePort> = {},
): ContentTemplatePort => ({
	listTemplates: vi.fn().mockResolvedValue([]),
	getTemplate: vi.fn().mockResolvedValue(null),
	createTemplate: vi.fn().mockRejectedValue(new Error("Not implemented")),
	submitForApproval: vi.fn().mockRejectedValue(new Error("Not implemented")),
	deleteTemplate: vi.fn().mockResolvedValue(undefined),
	sendTemplateMessage: vi.fn().mockResolvedValue({
		messageSid: asMessageSid("SM00000000000000000000000000000123"),
	}),
	...overrides,
});

const buildTwilioConfig = (
	overrides: Partial<TwilioConfig> = {},
): TwilioConfig => ({
	whatsappFrom: toE164PhoneNumber("+15555550123"),
	...overrides,
});

const validSid = "HX1234567890abcdef1234567890abcdef" as ContentSid;
const validTo = toWhatsAppNumber("+15555551234");

const buildApprovedTemplate = (
	overrides: Partial<Template> = {},
): Template => ({
	sid: validSid,
	friendlyName: "test_template",
	language: "en",
	body: "Hello {{1}}, your order {{2}} is ready",
	contentType: "twilio/text",
	variables: [
		{ index: 1, exampleValue: "John" },
		{ index: 2, exampleValue: "12345" },
	],
	approvalStatus: "approved",
	category: "UTILITY",
	dateCreated: new Date("2024-01-01"),
	dateUpdated: new Date("2024-01-01"),
	...overrides,
});

describe("sendTemplateMessage use case", () => {
	let templatePort: ContentTemplatePort;
	let twilioConfig: TwilioConfig;

	beforeEach(() => {
		vi.clearAllMocks();
		templatePort = buildTemplatePort();
		twilioConfig = buildTwilioConfig();
	});

	describe("sender config validation", () => {
		it("succeeds when only whatsappFrom is configured", async () => {
			const template = buildApprovedTemplate();
			templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
				sendTemplateMessage: vi.fn().mockResolvedValue({
					messageSid: asMessageSid("SM00000000000000000000000000000123"),
				}),
			});
			twilioConfig = buildTwilioConfig({
				whatsappFrom: toE164PhoneNumber("+15555550123"),
				messagingServiceSid: undefined,
			});

			const sendTemplateMessage = createSendTemplateMessage({
				templatePort,
				twilioConfig,
			});

			const result = await sendTemplateMessage({
				contentSid: validSid,
				to: validTo,
				variables: { 1: "Alice", 2: "12345" },
			});

			expect(result.messageSid).toBe("SM00000000000000000000000000000123");
		});

		it("succeeds when both whatsappFrom and messagingServiceSid are configured", async () => {
			const template = buildApprovedTemplate();
			templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
				sendTemplateMessage: vi.fn().mockResolvedValue({
					messageSid: asMessageSid("SM00000000000000000000000000000789"),
				}),
			});
			twilioConfig = buildTwilioConfig({
				whatsappFrom: toE164PhoneNumber("+15555550123"),
				messagingServiceSid: "MG123",
			});

			const sendTemplateMessage = createSendTemplateMessage({
				templatePort,
				twilioConfig,
			});

			const result = await sendTemplateMessage({
				contentSid: validSid,
				to: validTo,
				variables: { 1: "Charlie", 2: "11111" },
			});

			expect(result.messageSid).toBe("SM00000000000000000000000000000789");
		});
	});

	describe("template validation", () => {
		it("throws TemplateNotFoundError when template does not exist", async () => {
			templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(null),
			});

			const sendTemplateMessage = createSendTemplateMessage({
				templatePort,
				twilioConfig,
			});

			await expect(
				sendTemplateMessage({
					contentSid: validSid,
					to: validTo,
				}),
			).rejects.toThrow(TemplateNotFoundError);
		});

		it("throws TemplateNotApprovedError when template is not approved", async () => {
			const draftTemplate = buildApprovedTemplate({ approvalStatus: "draft" });
			templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(draftTemplate),
			});

			const sendTemplateMessage = createSendTemplateMessage({
				templatePort,
				twilioConfig,
			});

			await expect(
				sendTemplateMessage({
					contentSid: validSid,
					to: validTo,
					variables: { 1: "Alice", 2: "12345" },
				}),
			).rejects.toThrow(TemplateNotApprovedError);
		});
	});

	describe("variable validation", () => {
		it("throws TemplateVariableMappingError when variables are missing", async () => {
			const template = buildApprovedTemplate();
			templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
			});

			const sendTemplateMessage = createSendTemplateMessage({
				templatePort,
				twilioConfig,
			});

			await expect(
				sendTemplateMessage({
					contentSid: validSid,
					to: validTo,
					variables: { 1: "Alice" }, // missing {{2}}
				}),
			).rejects.toThrow(TemplateVariableMappingError);
		});

		it("succeeds when all variables are provided", async () => {
			const template = buildApprovedTemplate();
			templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
				sendTemplateMessage: vi.fn().mockResolvedValue({
					messageSid: asMessageSid("SM00000000000000000000000000000999"),
				}),
			});

			const sendTemplateMessage = createSendTemplateMessage({
				templatePort,
				twilioConfig,
			});

			const result = await sendTemplateMessage({
				contentSid: validSid,
				to: validTo,
				variables: { 1: "Alice", 2: "12345" },
			});

			expect(result.messageSid).toBe("SM00000000000000000000000000000999");
			expect(result.to).toBe(validTo);
		});
	});
});
