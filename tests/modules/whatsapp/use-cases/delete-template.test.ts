import { describe, expect, it, vi } from "vitest";
import type { ContentTemplatePort } from "@/modules/whatsapp/application/ports/content-template-port";
import { createDeleteTemplate } from "@/modules/whatsapp/application/use-cases/delete-template";
import {
	type ContentSid,
	DELETABLE_STATUSES,
	type Template,
	type TemplateApprovalStatus,
} from "@/modules/whatsapp/domain/template";
import {
	TemplateNotDeletableError,
	TemplateNotFoundError,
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

describe("deleteTemplate use case", () => {
	describe("successful deletion", () => {
		it("deletes a draft template", async () => {
			const template = buildTemplate({ approvalStatus: "draft" });
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
				deleteTemplate: vi.fn().mockResolvedValue(undefined),
			});
			const cacheGateway = buildCacheGateway();

			const deleteTemplate = createDeleteTemplate({
				templatePort,
				cacheGateway,
			});

			await deleteTemplate({ sid: validSid });

			expect(templatePort.deleteTemplate).toHaveBeenCalledWith(validSid);
		});

		it("deletes a rejected template", async () => {
			const template = buildTemplate({ approvalStatus: "rejected" });
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
				deleteTemplate: vi.fn().mockResolvedValue(undefined),
			});
			const cacheGateway = buildCacheGateway();

			const deleteTemplate = createDeleteTemplate({
				templatePort,
				cacheGateway,
			});

			await deleteTemplate({ sid: validSid });

			expect(templatePort.deleteTemplate).toHaveBeenCalledWith(validSid);
		});
	});

	describe("cache invalidation", () => {
		it("invalidates template list cache after deletion", async () => {
			const template = buildTemplate({ approvalStatus: "draft" });
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
				deleteTemplate: vi.fn().mockResolvedValue(undefined),
			});
			const cacheGateway = buildCacheGateway({
				delete: vi.fn().mockResolvedValue(undefined),
			});

			const deleteTemplate = createDeleteTemplate({
				templatePort,
				cacheGateway,
			});

			await deleteTemplate({ sid: validSid });

			expect(cacheGateway.delete).toHaveBeenCalled();
		});

		it("passes accountId to cache invalidation", async () => {
			const template = buildTemplate({ approvalStatus: "draft" });
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
				deleteTemplate: vi.fn().mockResolvedValue(undefined),
			});
			const cacheGateway = buildCacheGateway({
				delete: vi.fn().mockResolvedValue(undefined),
			});

			const deleteTemplate = createDeleteTemplate({
				templatePort,
				cacheGateway,
			});

			await deleteTemplate({ sid: validSid, accountId: "account-789" });

			expect(cacheGateway.delete).toHaveBeenCalledWith(
				expect.any(Object),
				expect.objectContaining({ accountId: "account-789" }),
			);
		});
	});

	describe("not found error", () => {
		it("throws TemplateNotFoundError when template does not exist", async () => {
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(null),
			});
			const cacheGateway = buildCacheGateway();

			const deleteTemplate = createDeleteTemplate({
				templatePort,
				cacheGateway,
			});

			await expect(deleteTemplate({ sid: validSid })).rejects.toThrow(
				TemplateNotFoundError,
			);
			expect(templatePort.deleteTemplate).not.toHaveBeenCalled();
		});

		it("includes SID in not found error", async () => {
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(null),
			});
			const cacheGateway = buildCacheGateway();

			const deleteTemplate = createDeleteTemplate({
				templatePort,
				cacheGateway,
			});

			try {
				await deleteTemplate({ sid: validSid });
				expect.fail("Should have thrown");
			} catch (error) {
				expect(error).toBeInstanceOf(TemplateNotFoundError);
				expect((error as TemplateNotFoundError).message).toContain(validSid);
			}
		});
	});

	describe("not deletable error", () => {
		const nonDeletableStatuses: TemplateApprovalStatus[] = [
			"pending",
			"approved",
			"paused",
			"disabled",
		];

		it.each(
			nonDeletableStatuses,
		)("throws TemplateNotDeletableError for %s status", async (status) => {
			const template = buildTemplate({ approvalStatus: status });
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
			});
			const cacheGateway = buildCacheGateway();

			const deleteTemplate = createDeleteTemplate({
				templatePort,
				cacheGateway,
			});

			await expect(deleteTemplate({ sid: validSid })).rejects.toThrow(
				TemplateNotDeletableError,
			);
			expect(templatePort.deleteTemplate).not.toHaveBeenCalled();
		});

		it("includes current status in not deletable error", async () => {
			const template = buildTemplate({ approvalStatus: "approved" });
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
			});
			const cacheGateway = buildCacheGateway();

			const deleteTemplate = createDeleteTemplate({
				templatePort,
				cacheGateway,
			});

			try {
				await deleteTemplate({ sid: validSid });
				expect.fail("Should have thrown");
			} catch (error) {
				expect(error).toBeInstanceOf(TemplateNotDeletableError);
				expect((error as TemplateNotDeletableError).message).toContain(
					"approved",
				);
			}
		});
	});

	describe("deletable statuses", () => {
		it.each(
			DELETABLE_STATUSES,
		)("allows deletion of %s templates", async (status) => {
			const template = buildTemplate({ approvalStatus: status });
			const templatePort = buildTemplatePort({
				getTemplate: vi.fn().mockResolvedValue(template),
				deleteTemplate: vi.fn().mockResolvedValue(undefined),
			});
			const cacheGateway = buildCacheGateway();

			const deleteTemplate = createDeleteTemplate({
				templatePort,
				cacheGateway,
			});

			await expect(deleteTemplate({ sid: validSid })).resolves.toBeUndefined();
			expect(templatePort.deleteTemplate).toHaveBeenCalledWith(validSid);
		});
	});
});
