import { describe, expect, it, vi } from "vitest";
import type { ContentTemplatePort } from "@/modules/whatsapp/application/ports/content-template-port";
import { createListTemplates } from "@/modules/whatsapp/application/use-cases/list-templates";
import type {
	ContentSid,
	TemplateSummary,
} from "@/modules/whatsapp/domain/template";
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

const buildTemplateSummary = (
	overrides: Partial<TemplateSummary> = {},
): TemplateSummary => ({
	sid: "HX1234567890abcdef1234567890abcdef" as ContentSid,
	friendlyName: "test_template",
	language: "en",
	contentType: "twilio/text",
	approvalStatus: "approved",
	variableCount: 1,
	dateCreated: new Date("2024-01-01"),
	dateUpdated: new Date("2024-01-01"),
	...overrides,
});

describe("listTemplates use case", () => {
	describe("cache behavior", () => {
		it("returns cached templates when available", async () => {
			const cachedTemplates = [buildTemplateSummary()];
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(cachedTemplates),
			});
			const templatePort = buildTemplatePort();

			const listTemplates = createListTemplates({
				templatePort,
				cacheGateway,
			});

			const result = await listTemplates({});

			expect(result.templates).toEqual(cachedTemplates);
			expect(templatePort.listTemplates).not.toHaveBeenCalled();
		});

		it("fetches from port when cache is empty", async () => {
			const freshTemplates = [buildTemplateSummary()];
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(null),
				set: vi.fn().mockResolvedValue(undefined),
			});
			const templatePort = buildTemplatePort({
				listTemplates: vi.fn().mockResolvedValue(freshTemplates),
			});

			const listTemplates = createListTemplates({
				templatePort,
				cacheGateway,
			});

			const result = await listTemplates({});

			expect(result.templates).toEqual(freshTemplates);
			expect(templatePort.listTemplates).toHaveBeenCalledTimes(1);
			expect(cacheGateway.set).toHaveBeenCalled();
		});

		it("bypasses cache when bypassCache is true", async () => {
			const cachedTemplates = [
				buildTemplateSummary({ friendlyName: "cached" }),
			];
			const freshTemplates = [buildTemplateSummary({ friendlyName: "fresh" })];
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(cachedTemplates),
				set: vi.fn().mockResolvedValue(undefined),
			});
			const templatePort = buildTemplatePort({
				listTemplates: vi.fn().mockResolvedValue(freshTemplates),
			});

			const listTemplates = createListTemplates({
				templatePort,
				cacheGateway,
			});

			const result = await listTemplates({ bypassCache: true });

			expect(result.templates).toEqual(freshTemplates);
			expect(templatePort.listTemplates).toHaveBeenCalledTimes(1);
			expect(cacheGateway.set).toHaveBeenCalled();
		});

		it("updates cache when bypassing", async () => {
			const freshTemplates = [buildTemplateSummary()];
			const cacheGateway = buildCacheGateway({
				set: vi.fn().mockResolvedValue(undefined),
			});
			const templatePort = buildTemplatePort({
				listTemplates: vi.fn().mockResolvedValue(freshTemplates),
			});

			const listTemplates = createListTemplates({
				templatePort,
				cacheGateway,
			});

			await listTemplates({ bypassCache: true });

			expect(cacheGateway.set).toHaveBeenCalledWith(
				expect.any(Object), // policy
				expect.any(Object), // params
				freshTemplates,
			);
		});
	});

	describe("accountId parameter", () => {
		it("passes accountId to cache params when provided", async () => {
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(null),
				set: vi.fn().mockResolvedValue(undefined),
			});
			const templatePort = buildTemplatePort({
				listTemplates: vi.fn().mockResolvedValue([]),
			});

			const listTemplates = createListTemplates({
				templatePort,
				cacheGateway,
			});

			await listTemplates({ accountId: "account-123" });

			expect(cacheGateway.get).toHaveBeenCalledWith(
				expect.any(Object),
				expect.objectContaining({ accountId: "account-123" }),
			);
		});

		it("uses empty params when accountId is not provided", async () => {
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(null),
				set: vi.fn().mockResolvedValue(undefined),
			});
			const templatePort = buildTemplatePort({
				listTemplates: vi.fn().mockResolvedValue([]),
			});

			const listTemplates = createListTemplates({
				templatePort,
				cacheGateway,
			});

			await listTemplates({});

			expect(cacheGateway.get).toHaveBeenCalledWith(
				expect.any(Object),
				expect.not.objectContaining({ accountId: expect.any(String) }),
			);
		});
	});

	describe("empty results", () => {
		it("returns empty array when no templates exist", async () => {
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(null),
			});
			const templatePort = buildTemplatePort({
				listTemplates: vi.fn().mockResolvedValue([]),
			});

			const listTemplates = createListTemplates({
				templatePort,
				cacheGateway,
			});

			const result = await listTemplates({});

			expect(result.templates).toEqual([]);
		});

		it("returns empty array when cache returns null after loader", async () => {
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(null),
				set: vi.fn().mockResolvedValue(undefined),
			});
			const templatePort = buildTemplatePort({
				// Simulate loader returning null/undefined
				listTemplates: vi.fn().mockResolvedValue(undefined),
			});

			const listTemplates = createListTemplates({
				templatePort,
				cacheGateway,
			});

			const result = await listTemplates({});

			expect(result.templates).toEqual([]);
		});
	});

	describe("multiple templates", () => {
		it("returns all templates from port", async () => {
			const templates = [
				buildTemplateSummary({
					sid: "HX1234567890abcdef1234567890abcde1" as ContentSid,
					friendlyName: "template_1",
				}),
				buildTemplateSummary({
					sid: "HX1234567890abcdef1234567890abcde2" as ContentSid,
					friendlyName: "template_2",
				}),
				buildTemplateSummary({
					sid: "HX1234567890abcdef1234567890abcde3" as ContentSid,
					friendlyName: "template_3",
				}),
			];
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(null),
			});
			const templatePort = buildTemplatePort({
				listTemplates: vi.fn().mockResolvedValue(templates),
			});

			const listTemplates = createListTemplates({
				templatePort,
				cacheGateway,
			});

			const result = await listTemplates({});

			expect(result.templates).toHaveLength(3);
			expect(result.templates[0].friendlyName).toBe("template_1");
			expect(result.templates[2].friendlyName).toBe("template_3");
		});
	});
});
