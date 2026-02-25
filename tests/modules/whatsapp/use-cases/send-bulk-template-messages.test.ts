import { beforeEach, describe, expect, it, vi } from "vitest";
import { asMessageSid } from "@/modules/kernel/domain/ids";
import { toE164PhoneNumber } from "@/modules/kernel/domain/phone";
import type { Logger } from "@/modules/kernel/observability";
import type { ContentTemplatePort } from "@/modules/whatsapp/application/ports/content-template-port";
import { createSendBulkTemplateMessages } from "@/modules/whatsapp/application/use-cases/send-bulk-template-messages";
import type { TwilioConfig } from "@/modules/whatsapp/config";
import type { ContentSid, Template } from "@/modules/whatsapp/domain/template";
import {
	BulkSendLimitExceededError,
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

const buildLogger = (): Logger => ({
	debug: vi.fn(),
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
});

describe("sendBulkTemplateMessages use case", () => {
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

			const sendBulkTemplateMessages = createSendBulkTemplateMessages({
				templatePort,
				twilioConfig,
			});

			const result = await sendBulkTemplateMessages({
				contentSid: validSid,
				recipients: [
					{
						phone: toWhatsAppNumber("+1111111111"),
						variables: { 1: "Alice", 2: "12345" },
					},
				],
			});

			expect(result.sent).toBe(1);
		});
	});

	describe("variable validation", () => {
		it("aggregates missing variable errors for multiple recipients", async () => {
			const template = buildApprovedTemplate();
			templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
			});

			const sendBulkTemplateMessages = createSendBulkTemplateMessages({
				templatePort,
				twilioConfig,
			});

			try {
				await sendBulkTemplateMessages({
					contentSid: validSid,
					recipients: [
						{
							phone: toWhatsAppNumber("+1111111111"),
							variables: { 1: "Alice" },
						}, // missing {{2}}
						{
							phone: toWhatsAppNumber("+2222222222"),
							variables: { 1: "Bob", 2: "67890" },
						}, // valid
						{
							phone: toWhatsAppNumber("+3333333333"),
							id: "user-3",
							variables: {},
						}, // missing {{1}} and {{2}}
						{
							phone: toWhatsAppNumber("+4444444444"),
							variables: { 2: "99999" },
						}, // missing {{1}}
					],
				});
				expect.fail("Should have thrown TemplateVariableMappingError");
			} catch (error) {
				expect(error).toBeInstanceOf(TemplateVariableMappingError);
				const mappingError = error as TemplateVariableMappingError;

				// Should aggregate all unique missing indices
				expect(mappingError.details).toHaveProperty("missingIndices");
				expect(
					(mappingError.details as { missingIndices: number[] }).missingIndices,
				).toEqual([1, 2]);

				// Should have per-recipient failures
				expect(mappingError.recipientFailures).toBeDefined();
				expect(mappingError.recipientFailures).toHaveLength(3);

				// First recipient - missing {{2}}
				expect(mappingError.recipientFailures?.[0]).toEqual({
					recipientIndex: 0,
					missingIndices: [2],
				});

				// Third recipient (index 2) - missing both, has ID
				expect(mappingError.recipientFailures?.[1]).toEqual({
					recipientId: "user-3",
					recipientIndex: 2,
					missingIndices: [1, 2],
				});

				// Fourth recipient (index 3) - missing {{1}}
				expect(mappingError.recipientFailures?.[2]).toEqual({
					recipientIndex: 3,
					missingIndices: [1],
				});
			}
		});

		it("includes recipient IDs in failures when provided", async () => {
			const template = buildApprovedTemplate();
			templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
			});

			const sendBulkTemplateMessages = createSendBulkTemplateMessages({
				templatePort,
				twilioConfig,
			});

			try {
				await sendBulkTemplateMessages({
					contentSid: validSid,
					recipients: [
						{
							phone: toWhatsAppNumber("+1111111111"),
							id: "customer-abc",
							variables: {},
						},
						{
							phone: toWhatsAppNumber("+2222222222"),
							id: "customer-xyz",
							variables: { 1: "X" },
						},
					],
				});
				expect.fail("Should have thrown TemplateVariableMappingError");
			} catch (error) {
				expect(error).toBeInstanceOf(TemplateVariableMappingError);
				const mappingError = error as TemplateVariableMappingError;

				expect(mappingError.recipientFailures).toHaveLength(2);
				expect(mappingError.recipientFailures?.[0]?.recipientId).toBe(
					"customer-abc",
				);
				expect(mappingError.recipientFailures?.[1]?.recipientId).toBe(
					"customer-xyz",
				);
			}
		});

		it("formats error message with recipient details", async () => {
			const template = buildApprovedTemplate();
			templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
			});

			const sendBulkTemplateMessages = createSendBulkTemplateMessages({
				templatePort,
				twilioConfig,
			});

			try {
				await sendBulkTemplateMessages({
					contentSid: validSid,
					recipients: [
						{ phone: toWhatsAppNumber("+1111111111"), variables: {} },
						{
							phone: toWhatsAppNumber("+2222222222"),
							id: "user-123",
							variables: { 2: "val" },
						},
					],
				});
				expect.fail("Should have thrown TemplateVariableMappingError");
			} catch (error) {
				expect(error).toBeInstanceOf(TemplateVariableMappingError);
				const mappingError = error as TemplateVariableMappingError;

				expect(mappingError.message).toContain("2 recipient(s)");
				expect(mappingError.message).toContain("[index 0]");
				expect(mappingError.message).toContain("[user-123]");
				expect(mappingError.message).toContain("{{1}}");
				expect(mappingError.message).toContain("{{2}}");
			}
		});

		it("does not throw when all recipients have required variables", async () => {
			const template = buildApprovedTemplate();
			templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
				sendTemplateMessage: vi.fn().mockResolvedValue({
					messageSid: asMessageSid("SM00000000000000000000000000000123"),
				}),
			});

			const sendBulkTemplateMessages = createSendBulkTemplateMessages({
				templatePort,
				twilioConfig,
			});

			const result = await sendBulkTemplateMessages({
				contentSid: validSid,
				recipients: [
					{
						phone: toWhatsAppNumber("+1111111111"),
						variables: { 1: "Alice", 2: "12345" },
					},
					{
						phone: toWhatsAppNumber("+2222222222"),
						variables: { 1: "Bob", 2: "67890" },
					},
				],
			});

			expect(result.sent).toBe(2);
			expect(result.failed).toBe(0);
		});

		it("allows empty variables when template has no variables", async () => {
			const templateNoVars = buildApprovedTemplate({
				body: "Hello, your order is ready",
				variables: [],
			});
			templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(templateNoVars),
				sendTemplateMessage: vi.fn().mockResolvedValue({
					messageSid: asMessageSid("SM00000000000000000000000000000123"),
				}),
			});

			const sendBulkTemplateMessages = createSendBulkTemplateMessages({
				templatePort,
				twilioConfig,
			});

			const result = await sendBulkTemplateMessages({
				contentSid: validSid,
				recipients: [
					{ phone: toWhatsAppNumber("+1111111111") },
					{ phone: toWhatsAppNumber("+2222222222"), variables: {} },
				],
			});

			expect(result.sent).toBe(2);
			expect(result.failed).toBe(0);
		});
	});

	describe("logging", () => {
		it("logs failures when a recipient send fails", async () => {
			const template = buildApprovedTemplate();
			const logger = buildLogger();
			templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
				sendTemplateMessage: vi
					.fn()
					.mockRejectedValue(new Error("Twilio failure")),
			});

			const sendBulkTemplateMessages = createSendBulkTemplateMessages({
				templatePort,
				twilioConfig,
				logger,
			});

			const result = await sendBulkTemplateMessages({
				contentSid: validSid,
				recipients: [
					{
						phone: toWhatsAppNumber("+1111111111"),
						variables: { 1: "Alice", 2: "12345" },
					},
				],
			});

			expect(result.failed).toBe(1);
			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "whatsapp.bulk_send.recipient_failed",
					error: "Twilio failure",
					details: expect.objectContaining({
						contentSid: validSid,
						phone: "whatsapp:+1111111111",
					}),
				}),
			);
		});
	});

	describe("template validation", () => {
		it("throws TemplateNotFoundError when template does not exist", async () => {
			templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(null),
			});

			const sendBulkTemplateMessages = createSendBulkTemplateMessages({
				templatePort,
				twilioConfig,
			});

			await expect(
				sendBulkTemplateMessages({
					contentSid: validSid,
					recipients: [
						{ phone: toWhatsAppNumber("+1111111111"), variables: {} },
					],
				}),
			).rejects.toThrow(TemplateNotFoundError);
		});

		it("throws TemplateNotApprovedError when template is not approved", async () => {
			const draftTemplate = buildApprovedTemplate({ approvalStatus: "draft" });
			templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(draftTemplate),
			});

			const sendBulkTemplateMessages = createSendBulkTemplateMessages({
				templatePort,
				twilioConfig,
			});

			await expect(
				sendBulkTemplateMessages({
					contentSid: validSid,
					recipients: [
						{ phone: toWhatsAppNumber("+1111111111"), variables: {} },
					],
				}),
			).rejects.toThrow(TemplateNotApprovedError);
		});
	});

	describe("bulk send limit", () => {
		it("throws BulkSendLimitExceededError when recipient count exceeds limit", async () => {
			const templateNoVars = buildApprovedTemplate({
				body: "Hello, your order is ready",
				variables: [],
			});
			templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(templateNoVars),
			});

			const sendBulkTemplateMessages = createSendBulkTemplateMessages({
				templatePort,
				twilioConfig,
			});

			// Create more recipients than the limit (TEMPLATE_LIMITS.maxBulkRecipients = 250)
			const tooManyRecipients = Array.from({ length: 251 }, (_, i) => ({
				phone: `+1${String(i).padStart(10, "0")}`,
				variables: {},
			}));

			await expect(
				sendBulkTemplateMessages({
					contentSid: validSid,
					recipients: tooManyRecipients,
				}),
			).rejects.toThrow(BulkSendLimitExceededError);
		});
	});
});
