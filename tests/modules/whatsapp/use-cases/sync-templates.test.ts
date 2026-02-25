import { describe, expect, it, vi } from "vitest";
import type { ContentTemplatePort } from "@/modules/whatsapp/application/ports/content-template-port";
import { createSyncTemplates } from "@/modules/whatsapp/application/use-cases/sync-templates";
import { TEMPLATE_LIMITS } from "@/modules/whatsapp/config";
import type {
	ContentSid,
	TemplateSummary,
} from "@/modules/whatsapp/domain/template";
import { TemplateSyncCooldownError } from "@/modules/whatsapp/domain/template-errors";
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

const buildClock = (date: Date = new Date("2024-01-15T12:00:00.000Z")) => ({
	now: vi.fn().mockReturnValue(date),
});

describe("syncTemplates use case", () => {
	describe("successful sync", () => {
		it("fetches templates from port and caches them", async () => {
			const templates = [buildTemplateSummary()];
			const templatePort = buildTemplatePort({
				listTemplates: vi.fn().mockResolvedValue(templates),
			});
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(null), // no cooldown
				set: vi.fn().mockResolvedValue(undefined),
			});
			const clock = buildClock();

			const syncTemplates = createSyncTemplates({
				templatePort,
				cacheGateway,
				clock,
			});

			const result = await syncTemplates({});

			expect(result.templates).toEqual(templates);
			expect(templatePort.listTemplates).toHaveBeenCalledTimes(1);
			expect(cacheGateway.set).toHaveBeenCalledTimes(2); // once for list, once for timestamp
		});

		it("returns syncedAt timestamp", async () => {
			const fixedDate = new Date("2024-01-15T12:00:00.000Z");
			const templatePort = buildTemplatePort({
				listTemplates: vi.fn().mockResolvedValue([]),
			});
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(null),
				set: vi.fn().mockResolvedValue(undefined),
			});
			const clock = buildClock(fixedDate);

			const syncTemplates = createSyncTemplates({
				templatePort,
				cacheGateway,
				clock,
			});

			const result = await syncTemplates({});

			expect(result.syncedAt).toEqual(fixedDate);
		});

		it("updates cache with template list", async () => {
			const templates = [
				buildTemplateSummary({ friendlyName: "template_1" }),
				buildTemplateSummary({
					sid: "HX2222222222222222222222222222222" as ContentSid,
					friendlyName: "template_2",
				}),
			];
			const templatePort = buildTemplatePort({
				listTemplates: vi.fn().mockResolvedValue(templates),
			});
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(null),
				set: vi.fn().mockResolvedValue(undefined),
			});
			const clock = buildClock();

			const syncTemplates = createSyncTemplates({
				templatePort,
				cacheGateway,
				clock,
			});

			await syncTemplates({});

			expect(cacheGateway.set).toHaveBeenCalledWith(
				expect.objectContaining({ name: "whatsapp.templates.list" }),
				expect.any(Object),
				templates,
			);
		});

		it("updates sync timestamp in cache", async () => {
			const fixedDate = new Date("2024-01-15T12:00:00.000Z");
			const templatePort = buildTemplatePort({
				listTemplates: vi.fn().mockResolvedValue([]),
			});
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(null),
				set: vi.fn().mockResolvedValue(undefined),
			});
			const clock = buildClock(fixedDate);

			const syncTemplates = createSyncTemplates({
				templatePort,
				cacheGateway,
				clock,
			});

			await syncTemplates({});

			expect(cacheGateway.set).toHaveBeenCalledWith(
				expect.objectContaining({ name: "whatsapp.templates.sync_timestamp" }),
				expect.any(Object),
				fixedDate.getTime(),
			);
		});
	});

	describe("cooldown enforcement", () => {
		it("throws TemplateSyncCooldownError when within cooldown period", async () => {
			const now = new Date("2024-01-15T12:00:30.000Z");
			const lastSyncMs = new Date("2024-01-15T12:00:10.000Z").getTime(); // 20 seconds ago
			const templatePort = buildTemplatePort();
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(lastSyncMs),
			});
			const clock = buildClock(now);

			const syncTemplates = createSyncTemplates({
				templatePort,
				cacheGateway,
				clock,
			});

			await expect(syncTemplates({})).rejects.toThrow(
				TemplateSyncCooldownError,
			);
		});

		it("includes remaining seconds in cooldown error", async () => {
			const now = new Date("2024-01-15T12:00:20.000Z"); // 20 seconds since last sync
			const lastSyncMs = new Date("2024-01-15T12:00:00.000Z").getTime();
			const templatePort = buildTemplatePort();
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(lastSyncMs),
			});
			const clock = buildClock(now);

			const syncTemplates = createSyncTemplates({
				templatePort,
				cacheGateway,
				clock,
			});

			try {
				await syncTemplates({});
				expect.fail("Should have thrown TemplateSyncCooldownError");
			} catch (error) {
				expect(error).toBeInstanceOf(TemplateSyncCooldownError);
				const cooldownError = error as TemplateSyncCooldownError;
				expect(cooldownError.remainingSeconds).toBe(
					TEMPLATE_LIMITS.syncCooldownSeconds - 20,
				);
			}
		});

		it("allows sync when cooldown has elapsed", async () => {
			const now = new Date("2024-01-15T12:01:00.000Z"); // 60 seconds since last sync
			const lastSyncMs = new Date("2024-01-15T12:00:00.000Z").getTime();
			const templates = [buildTemplateSummary()];
			const templatePort = buildTemplatePort({
				listTemplates: vi.fn().mockResolvedValue(templates),
			});
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(lastSyncMs),
				set: vi.fn().mockResolvedValue(undefined),
			});
			const clock = buildClock(now);

			const syncTemplates = createSyncTemplates({
				templatePort,
				cacheGateway,
				clock,
			});

			const result = await syncTemplates({});

			expect(result.templates).toEqual(templates);
		});

		it("allows sync when no previous timestamp exists", async () => {
			const templates = [buildTemplateSummary()];
			const templatePort = buildTemplatePort({
				listTemplates: vi.fn().mockResolvedValue(templates),
			});
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(null),
				set: vi.fn().mockResolvedValue(undefined),
			});
			const clock = buildClock();

			const syncTemplates = createSyncTemplates({
				templatePort,
				cacheGateway,
				clock,
			});

			const result = await syncTemplates({});

			expect(result.templates).toEqual(templates);
		});
	});

	describe("accountId parameter", () => {
		it("passes accountId to cache operations when provided", async () => {
			const templatePort = buildTemplatePort({
				listTemplates: vi.fn().mockResolvedValue([]),
			});
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(null),
				set: vi.fn().mockResolvedValue(undefined),
			});
			const clock = buildClock();

			const syncTemplates = createSyncTemplates({
				templatePort,
				cacheGateway,
				clock,
			});

			await syncTemplates({ accountId: "account-123" });

			expect(cacheGateway.get).toHaveBeenCalledWith(
				expect.any(Object),
				expect.objectContaining({ accountId: "account-123" }),
			);
			expect(cacheGateway.set).toHaveBeenCalledWith(
				expect.objectContaining({ name: "whatsapp.templates.list" }),
				expect.objectContaining({ accountId: "account-123" }),
				expect.any(Array),
			);
		});

		it("uses empty params when accountId is not provided", async () => {
			const templatePort = buildTemplatePort({
				listTemplates: vi.fn().mockResolvedValue([]),
			});
			const cacheGateway = buildCacheGateway({
				get: vi.fn().mockResolvedValue(null),
				set: vi.fn().mockResolvedValue(undefined),
			});
			const clock = buildClock();

			const syncTemplates = createSyncTemplates({
				templatePort,
				cacheGateway,
				clock,
			});

			await syncTemplates({});

			expect(cacheGateway.get).toHaveBeenCalledWith(
				expect.any(Object),
				expect.not.objectContaining({ accountId: expect.any(String) }),
			);
		});
	});
});
