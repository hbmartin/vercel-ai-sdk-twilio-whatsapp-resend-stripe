import { describe, expect, it, vi } from "vitest";
import type { ContentTemplatePort } from "@/modules/whatsapp/application/ports/content-template-port";
import { createCreateTemplate } from "@/modules/whatsapp/application/use-cases/create-template";
import type {
	ContentSid,
	CreateTemplateInput,
	Template,
} from "@/modules/whatsapp/domain/template";
import { TemplateValidationError } from "@/modules/whatsapp/domain/template-errors";
import { buildCacheGateway } from "@/tests/modules/kernel/cache/helpers";

const buildTemplatePort = (
	overrides: Partial<ContentTemplatePort> = {},
): ContentTemplatePort => ({
	listTemplates: vi.fn().mockResolvedValue([]),
	getTemplate: vi.fn().mockResolvedValue(null),
	createTemplate: vi.fn().mockRejectedValue(new Error("Not implemented")),
	submitForApproval: vi.fn().mockRejectedValue(new Error("Not implemented")),
	deleteTemplate: vi.fn().mockResolvedValue(undefined),
	sendTemplateMessage: vi.fn().mockRejectedValue(new Error("Not implemented")),
	...overrides,
});

const buildTemplate = (overrides: Partial<Template> = {}): Template => ({
	sid: "HX1234567890abcdef1234567890abcdef" as ContentSid,
	friendlyName: "test_template",
	language: "en",
	body: "Hello {{1}}, your order {{2}} is ready.",
	contentType: "twilio/text",
	variables: [{ index: 1 }, { index: 2 }],
	approvalStatus: "draft",
	dateCreated: new Date("2024-01-01"),
	dateUpdated: new Date("2024-01-01"),
	...overrides,
});

const buildTextInput = (): CreateTemplateInput => ({
	type: "text",
	friendlyName: "test_template",
	language: "en",
	body: "Hello {{1}}, your order {{2}} is ready.",
	category: "UTILITY",
});

const buildCallToActionInput = (): CreateTemplateInput => ({
	type: "call-to-action",
	friendlyName: "cta_template",
	language: "en",
	body: "Click the button below to visit our site.",
	category: "MARKETING",
	buttons: [{ type: "URL", text: "Visit", url: "https://example.com" }],
});

const buildQuickReplyInput = (): CreateTemplateInput => ({
	type: "quick-reply",
	friendlyName: "quick_reply_template",
	language: "en",
	body: "How was your experience?",
	category: "UTILITY",
	quickReplies: ["Great", "Good", "Poor"],
});

const buildCardInput = (): CreateTemplateInput => ({
	type: "card",
	friendlyName: "card_template",
	language: "en",
	title: "Special Offer",
	body: "Get 20% off your next order!",
	category: "MARKETING",
});

const buildCarouselInput = (): CreateTemplateInput => ({
	type: "carousel",
	friendlyName: "carousel_template",
	language: "en",
	body: "Check out our products",
	category: "MARKETING",
	cards: [
		{ title: "Product 1", body: "Description 1" },
		{ title: "Product 2", body: "Description 2" },
	],
});

describe("createTemplate use case", () => {
	describe("successful creation", () => {
		it("creates a text template with extracted variables", async () => {
			const createdTemplate = buildTemplate();
			const templatePort = buildTemplatePort({
				createTemplate: vi.fn().mockResolvedValue(createdTemplate),
			});
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const result = await createTemplate({
				input: buildTextInput(),
			});

			expect(result.template).toEqual(createdTemplate);
			expect(result.warnings).toEqual([]);
			expect(result.submittedForApproval).toBe(false);
			expect(templatePort.createTemplate).toHaveBeenCalledWith(
				expect.objectContaining({
					friendlyName: "test_template",
					body: "Hello {{1}}, your order {{2}} is ready.",
					variables: [{ index: 1 }, { index: 2 }],
				}),
			);
		});

		it("creates a call-to-action template", async () => {
			const createdTemplate = buildTemplate({
				contentType: "twilio/call-to-action",
			});
			const templatePort = buildTemplatePort({
				createTemplate: vi.fn().mockResolvedValue(createdTemplate),
			});
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const result = await createTemplate({
				input: buildCallToActionInput(),
			});

			expect(result.template.contentType).toBe("twilio/call-to-action");
		});

		it("creates a quick-reply template", async () => {
			const createdTemplate = buildTemplate({
				contentType: "twilio/quick-reply",
			});
			const templatePort = buildTemplatePort({
				createTemplate: vi.fn().mockResolvedValue(createdTemplate),
			});
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const result = await createTemplate({
				input: buildQuickReplyInput(),
			});

			expect(result.template.contentType).toBe("twilio/quick-reply");
		});

		it("creates a card template", async () => {
			const createdTemplate = buildTemplate({ contentType: "twilio/card" });
			const templatePort = buildTemplatePort({
				createTemplate: vi.fn().mockResolvedValue(createdTemplate),
			});
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const result = await createTemplate({
				input: buildCardInput(),
			});

			expect(result.template.contentType).toBe("twilio/card");
		});

		it("creates a carousel template", async () => {
			const createdTemplate = buildTemplate({ contentType: "twilio/carousel" });
			const templatePort = buildTemplatePort({
				createTemplate: vi.fn().mockResolvedValue(createdTemplate),
			});
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const result = await createTemplate({
				input: buildCarouselInput(),
			});

			expect(result.template.contentType).toBe("twilio/carousel");
		});

		it("uses provided variables instead of extracting", async () => {
			const createdTemplate = buildTemplate();
			const templatePort = buildTemplatePort({
				createTemplate: vi.fn().mockResolvedValue(createdTemplate),
			});
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const input: CreateTemplateInput = {
				...buildTextInput(),
				variables: [
					{ index: 1, exampleValue: "John" },
					{ index: 2, exampleValue: "ORD-123" },
				],
			};

			await createTemplate({ input });

			expect(templatePort.createTemplate).toHaveBeenCalledWith(
				expect.objectContaining({
					variables: [
						{ index: 1, exampleValue: "John" },
						{ index: 2, exampleValue: "ORD-123" },
					],
				}),
			);
		});
	});

	describe("cache invalidation", () => {
		it("invalidates template list cache after creation", async () => {
			const createdTemplate = buildTemplate();
			const templatePort = buildTemplatePort({
				createTemplate: vi.fn().mockResolvedValue(createdTemplate),
			});
			const cacheGateway = buildCacheGateway({
				delete: vi.fn().mockResolvedValue(undefined),
			});

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			await createTemplate({ input: buildTextInput() });

			expect(cacheGateway.delete).toHaveBeenCalled();
		});

		it("passes accountId to cache invalidation", async () => {
			const createdTemplate = buildTemplate();
			const templatePort = buildTemplatePort({
				createTemplate: vi.fn().mockResolvedValue(createdTemplate),
			});
			const cacheGateway = buildCacheGateway({
				delete: vi.fn().mockResolvedValue(undefined),
			});

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			await createTemplate({
				input: buildTextInput(),
				accountId: "account-456",
			});

			expect(cacheGateway.delete).toHaveBeenCalledWith(
				expect.any(Object),
				expect.objectContaining({ accountId: "account-456" }),
			);
		});
	});

	describe("validation errors", () => {
		it("throws TemplateValidationError for invalid friendly name", async () => {
			const templatePort = buildTemplatePort();
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const input: CreateTemplateInput = {
				...buildTextInput(),
				friendlyName: "Invalid Name With Spaces!",
			};

			await expect(createTemplate({ input })).rejects.toThrow(
				TemplateValidationError,
			);
			expect(templatePort.createTemplate).not.toHaveBeenCalled();
		});

		it("throws TemplateValidationError for body exceeding length limit", async () => {
			const templatePort = buildTemplatePort();
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const input: CreateTemplateInput = {
				...buildTextInput(),
				body: "a".repeat(1100), // Exceeds 1024 char limit
			};

			await expect(createTemplate({ input })).rejects.toThrow(
				TemplateValidationError,
			);
		});

		it("includes validation issues in error", async () => {
			const templatePort = buildTemplatePort();
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const input: CreateTemplateInput = {
				...buildTextInput(),
				friendlyName: "",
			};

			try {
				await createTemplate({ input });
				expect.fail("Should have thrown");
			} catch (error) {
				expect(error).toBeInstanceOf(TemplateValidationError);
				expect(
					(error as TemplateValidationError).issues.length,
				).toBeGreaterThan(0);
			}
		});
	});

	describe("warnings handling", () => {
		// Note: Variable ratio warning triggers when fixed text is less than 10 chars per variable
		// Body with high variable ratio: "Hi {{1}} {{2}}" has 3 chars fixed text but 2 variables (needs 20 chars)
		const highVariableRatioBody = "Hi {{1}} and {{2}} ok."; // ~10 chars for 2 vars = warning

		it("throws when warnings exist and not acknowledged", async () => {
			const templatePort = buildTemplatePort();
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			// High variable ratio generates a warning
			const input: CreateTemplateInput = {
				...buildTextInput(),
				body: highVariableRatioBody,
			};

			await expect(createTemplate({ input })).rejects.toThrow(
				TemplateValidationError,
			);
		});

		it("proceeds when warnings exist and acknowledged", async () => {
			const createdTemplate = buildTemplate({
				body: highVariableRatioBody,
				variables: [{ index: 1 }, { index: 2 }],
			});
			const templatePort = buildTemplatePort({
				createTemplate: vi.fn().mockResolvedValue(createdTemplate),
			});
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const input: CreateTemplateInput = {
				...buildTextInput(),
				body: highVariableRatioBody,
			};

			const result = await createTemplate({
				input,
				acknowledgeWarnings: true,
			});

			expect(result.template).toBeDefined();
			expect(result.warnings.length).toBeGreaterThan(0);
		});

		it("returns warnings in result when acknowledged", async () => {
			const createdTemplate = buildTemplate({
				body: highVariableRatioBody,
				variables: [{ index: 1 }, { index: 2 }],
			});
			const templatePort = buildTemplatePort({
				createTemplate: vi.fn().mockResolvedValue(createdTemplate),
			});
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const input: CreateTemplateInput = {
				...buildTextInput(),
				body: highVariableRatioBody,
			};

			const result = await createTemplate({
				input,
				acknowledgeWarnings: true,
			});

			expect(result.warnings.some((w) => w.severity === "warning")).toBe(true);
		});
	});

	describe("auto-submit approval", () => {
		it("submits for approval when autoSubmitApproval is true", async () => {
			const createdTemplate = buildTemplate();
			const submittedTemplate = buildTemplate({ approvalStatus: "pending" });
			const templatePort = buildTemplatePort({
				createTemplate: vi.fn().mockResolvedValue(createdTemplate),
				submitForApproval: vi.fn().mockResolvedValue(submittedTemplate),
			});
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const result = await createTemplate({
				input: buildTextInput(),
				autoSubmitApproval: true,
			});

			expect(result.submittedForApproval).toBe(true);
			expect(result.template.approvalStatus).toBe("pending");
			expect(templatePort.submitForApproval).toHaveBeenCalledWith(
				createdTemplate.sid,
				"UTILITY",
			);
		});

		it("does not submit for approval when autoSubmitApproval is false", async () => {
			const createdTemplate = buildTemplate();
			const templatePort = buildTemplatePort({
				createTemplate: vi.fn().mockResolvedValue(createdTemplate),
				submitForApproval: vi.fn(),
			});
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const result = await createTemplate({
				input: buildTextInput(),
				autoSubmitApproval: false,
			});

			expect(result.submittedForApproval).toBe(false);
			expect(templatePort.submitForApproval).not.toHaveBeenCalled();
		});

		it("returns template with autoSubmitError when auto-submit fails", async () => {
			const createdTemplate = buildTemplate();
			const templatePort = buildTemplatePort({
				createTemplate: vi.fn().mockResolvedValue(createdTemplate),
				submitForApproval: vi
					.fn()
					.mockRejectedValue(new Error("Approval failed")),
			});
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const result = await createTemplate({
				input: buildTextInput(),
				autoSubmitApproval: true,
			});

			// Template should still be returned, but submittedForApproval should be false
			expect(result.template).toEqual(createdTemplate);
			expect(result.submittedForApproval).toBe(false);
			expect(result.autoSubmitError).toBe(
				"AUTO_SUBMIT_FAILED: Approval failed",
			);
		});

		it("returns autoSubmitError as string when error is not Error instance", async () => {
			const createdTemplate = buildTemplate();
			const templatePort = buildTemplatePort({
				createTemplate: vi.fn().mockResolvedValue(createdTemplate),
				submitForApproval: vi.fn().mockRejectedValue("String error"),
			});
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const result = await createTemplate({
				input: buildTextInput(),
				autoSubmitApproval: true,
			});

			expect(result.template).toEqual(createdTemplate);
			expect(result.submittedForApproval).toBe(false);
			expect(result.autoSubmitError).toBe("AUTO_SUBMIT_FAILED: String error");
		});

		it("does not set autoSubmitError when auto-submit succeeds", async () => {
			const createdTemplate = buildTemplate();
			const submittedTemplate = buildTemplate({ approvalStatus: "pending" });
			const templatePort = buildTemplatePort({
				createTemplate: vi.fn().mockResolvedValue(createdTemplate),
				submitForApproval: vi.fn().mockResolvedValue(submittedTemplate),
			});
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const result = await createTemplate({
				input: buildTextInput(),
				autoSubmitApproval: true,
			});

			expect(result.submittedForApproval).toBe(true);
			expect(result.autoSubmitError).toBeUndefined();
		});
	});

	describe("template type-specific validation", () => {
		it("validates quick-reply count (max 3)", async () => {
			const templatePort = buildTemplatePort();
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const input: CreateTemplateInput = {
				type: "quick-reply",
				friendlyName: "too_many_replies",
				language: "en",
				body: "Choose one",
				category: "UTILITY",
				quickReplies: ["A", "B", "C", "D"], // 4 exceeds limit
			};

			await expect(createTemplate({ input })).rejects.toThrow(
				TemplateValidationError,
			);
		});

		it("validates call-to-action button count (max 2)", async () => {
			const templatePort = buildTemplatePort();
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const input: CreateTemplateInput = {
				type: "call-to-action",
				friendlyName: "too_many_buttons",
				language: "en",
				body: "Click below",
				category: "MARKETING",
				buttons: [
					{ type: "URL", text: "Visit 1", url: "https://example1.com" },
					{ type: "URL", text: "Visit 2", url: "https://example2.com" },
					{ type: "URL", text: "Visit 3", url: "https://example3.com" },
				],
			};

			await expect(createTemplate({ input })).rejects.toThrow(
				TemplateValidationError,
			);
		});

		it("validates carousel card count (min 2)", async () => {
			const templatePort = buildTemplatePort();
			const cacheGateway = buildCacheGateway();

			const createTemplate = createCreateTemplate({
				templatePort,
				cacheGateway,
			});

			const input: CreateTemplateInput = {
				type: "carousel",
				friendlyName: "one_card_carousel",
				language: "en",
				body: "Check out",
				category: "MARKETING",
				cards: [{ title: "Only one" }], // Less than min 2
			};

			await expect(createTemplate({ input })).rejects.toThrow(
				TemplateValidationError,
			);
		});
	});
});
