import { describe, expect, it, vi } from "vitest";
import type { ContentTemplatePort } from "@/modules/whatsapp/application/ports/content-template-port";
import { createSubmitTemplateApproval } from "@/modules/whatsapp/application/use-cases/submit-template-approval";
import type {
	ContentSid,
	Template,
	TemplateApprovalStatus,
} from "@/modules/whatsapp/domain/template";
import {
	TemplateNotFoundError,
	TemplateNotSubmittableError,
} from "@/modules/whatsapp/domain/template-errors";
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
	body: "Hello {{1}}",
	contentType: "twilio/text",
	variables: [{ index: 1 }],
	approvalStatus: "draft",
	dateCreated: new Date("2024-01-01"),
	dateUpdated: new Date("2024-01-01"),
	...overrides,
});

const validSid = "HX1234567890abcdef1234567890abcdef" as ContentSid;

describe("submitTemplateApproval use case", () => {
	describe("successful submission", () => {
		it("submits a draft template for UTILITY category", async () => {
			const draftTemplate = buildTemplate({ approvalStatus: "draft" });
			const submittedTemplate = buildTemplate({
				approvalStatus: "pending",
				category: "UTILITY",
			});
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(draftTemplate),
				submitForApproval: vi.fn().mockResolvedValue(submittedTemplate),
			});
			const cacheGateway = buildCacheGateway();

			const submitTemplateApproval = createSubmitTemplateApproval({
				templatePort,
				cacheGateway,
			});

			const result = await submitTemplateApproval({
				sid: validSid,
				category: "UTILITY",
			});

			expect(result.approvalStatus).toBe("pending");
			expect(result.category).toBe("UTILITY");
			expect(templatePort.submitForApproval).toHaveBeenCalledWith(
				validSid,
				"UTILITY",
			);
		});

		it("submits a draft template for MARKETING category", async () => {
			const draftTemplate = buildTemplate({ approvalStatus: "draft" });
			const submittedTemplate = buildTemplate({
				approvalStatus: "pending",
				category: "MARKETING",
			});
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(draftTemplate),
				submitForApproval: vi.fn().mockResolvedValue(submittedTemplate),
			});
			const cacheGateway = buildCacheGateway();

			const submitTemplateApproval = createSubmitTemplateApproval({
				templatePort,
				cacheGateway,
			});

			const result = await submitTemplateApproval({
				sid: validSid,
				category: "MARKETING",
			});

			expect(result.approvalStatus).toBe("pending");
			expect(result.category).toBe("MARKETING");
			expect(templatePort.submitForApproval).toHaveBeenCalledWith(
				validSid,
				"MARKETING",
			);
		});
	});

	describe("cache invalidation", () => {
		it("invalidates template list cache after submission", async () => {
			const draftTemplate = buildTemplate({ approvalStatus: "draft" });
			const submittedTemplate = buildTemplate({ approvalStatus: "pending" });
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(draftTemplate),
				submitForApproval: vi.fn().mockResolvedValue(submittedTemplate),
			});
			const cacheGateway = buildCacheGateway({
				delete: vi.fn().mockResolvedValue(undefined),
			});

			const submitTemplateApproval = createSubmitTemplateApproval({
				templatePort,
				cacheGateway,
			});

			await submitTemplateApproval({ sid: validSid, category: "UTILITY" });

			expect(cacheGateway.delete).toHaveBeenCalled();
		});

		it("passes accountId to cache invalidation", async () => {
			const draftTemplate = buildTemplate({ approvalStatus: "draft" });
			const submittedTemplate = buildTemplate({ approvalStatus: "pending" });
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(draftTemplate),
				submitForApproval: vi.fn().mockResolvedValue(submittedTemplate),
			});
			const cacheGateway = buildCacheGateway({
				delete: vi.fn().mockResolvedValue(undefined),
			});

			const submitTemplateApproval = createSubmitTemplateApproval({
				templatePort,
				cacheGateway,
			});

			await submitTemplateApproval({
				sid: validSid,
				category: "UTILITY",
				accountId: "account-submit-123",
			});

			expect(cacheGateway.delete).toHaveBeenCalledWith(
				expect.any(Object),
				expect.objectContaining({ accountId: "account-submit-123" }),
			);
		});
	});

	describe("not found error", () => {
		it("throws TemplateNotFoundError when template does not exist", async () => {
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(null),
			});
			const cacheGateway = buildCacheGateway();

			const submitTemplateApproval = createSubmitTemplateApproval({
				templatePort,
				cacheGateway,
			});

			await expect(
				submitTemplateApproval({ sid: validSid, category: "UTILITY" }),
			).rejects.toThrow(TemplateNotFoundError);
			expect(templatePort.submitForApproval).not.toHaveBeenCalled();
		});

		it("includes SID in not found error", async () => {
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(null),
			});
			const cacheGateway = buildCacheGateway();

			const submitTemplateApproval = createSubmitTemplateApproval({
				templatePort,
				cacheGateway,
			});

			try {
				await submitTemplateApproval({ sid: validSid, category: "UTILITY" });
				expect.fail("Should have thrown");
			} catch (error) {
				expect(error).toBeInstanceOf(TemplateNotFoundError);
				expect((error as TemplateNotFoundError).message).toContain(validSid);
			}
		});
	});

	describe("not submittable error", () => {
		const nonSubmittableStatuses: TemplateApprovalStatus[] = [
			"pending",
			"approved",
			"rejected",
			"paused",
			"disabled",
		];

		it.each(
			nonSubmittableStatuses,
		)("throws TemplateNotSubmittableError for %s status", async (status) => {
			const template = buildTemplate({ approvalStatus: status });
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
			});
			const cacheGateway = buildCacheGateway();

			const submitTemplateApproval = createSubmitTemplateApproval({
				templatePort,
				cacheGateway,
			});

			await expect(
				submitTemplateApproval({ sid: validSid, category: "UTILITY" }),
			).rejects.toThrow(TemplateNotSubmittableError);
			expect(templatePort.submitForApproval).not.toHaveBeenCalled();
		});

		it("includes current status in not submittable error", async () => {
			const template = buildTemplate({ approvalStatus: "approved" });
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
			});
			const cacheGateway = buildCacheGateway();

			const submitTemplateApproval = createSubmitTemplateApproval({
				templatePort,
				cacheGateway,
			});

			try {
				await submitTemplateApproval({ sid: validSid, category: "UTILITY" });
				expect.fail("Should have thrown");
			} catch (error) {
				expect(error).toBeInstanceOf(TemplateNotSubmittableError);
				expect((error as TemplateNotSubmittableError).message).toContain(
					"approved",
				);
			}
		});
	});

	describe("only draft templates submittable", () => {
		it("allows submission only for draft status", async () => {
			const draftTemplate = buildTemplate({ approvalStatus: "draft" });
			const submittedTemplate = buildTemplate({ approvalStatus: "pending" });
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(draftTemplate),
				submitForApproval: vi.fn().mockResolvedValue(submittedTemplate),
			});
			const cacheGateway = buildCacheGateway();

			const submitTemplateApproval = createSubmitTemplateApproval({
				templatePort,
				cacheGateway,
			});

			const result = await submitTemplateApproval({
				sid: validSid,
				category: "UTILITY",
			});

			expect(result).toBeDefined();
			expect(templatePort.submitForApproval).toHaveBeenCalled();
		});
	});
});
