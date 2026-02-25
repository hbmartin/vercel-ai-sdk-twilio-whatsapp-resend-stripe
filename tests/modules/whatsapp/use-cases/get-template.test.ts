import { describe, expect, it, vi } from "vitest";
import type { ContentTemplatePort } from "@/modules/whatsapp/application/ports/content-template-port";
import { createGetTemplate } from "@/modules/whatsapp/application/use-cases/get-template";
import type { ContentSid, Template } from "@/modules/whatsapp/domain/template";
import { TemplateNotFoundError } from "@/modules/whatsapp/domain/template-errors";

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
	contentType: "twilio/text",
	approvalStatus: "approved",
	dateCreated: new Date("2024-01-01"),
	dateUpdated: new Date("2024-01-01"),
	types: {
		"twilio/text": {
			body: "Hello {{1}}",
		},
	},
	...overrides,
});

describe("getTemplate use case", () => {
	it("returns template when found", async () => {
		const template = buildTemplate();
		const templatePort = buildTemplatePort({
			getTemplate: vi.fn().mockResolvedValue(template),
		});

		const getTemplate = createGetTemplate({ templatePort });

		const result = await getTemplate({
			sid: "HX1234567890abcdef1234567890abcdef" as ContentSid,
		});

		expect(result).toEqual(template);
		expect(templatePort.getTemplate).toHaveBeenCalledWith(
			"HX1234567890abcdef1234567890abcdef",
		);
	});

	it("throws TemplateNotFoundError when template is not found", async () => {
		const templatePort = buildTemplatePort({
			getTemplate: vi.fn().mockResolvedValue(null),
		});

		const getTemplate = createGetTemplate({ templatePort });

		await expect(
			getTemplate({
				sid: "HX1234567890abcdef1234567890abcdef" as ContentSid,
			}),
		).rejects.toThrow(TemplateNotFoundError);
	});

	it("includes sid in TemplateNotFoundError", async () => {
		const templatePort = buildTemplatePort({
			getTemplate: vi.fn().mockResolvedValue(null),
		});

		const getTemplate = createGetTemplate({ templatePort });
		const sid = "HX1234567890abcdef1234567890abcdef" as ContentSid;

		try {
			await getTemplate({ sid });
			expect.fail("Should have thrown TemplateNotFoundError");
		} catch (error) {
			expect(error).toBeInstanceOf(TemplateNotFoundError);
			expect((error as TemplateNotFoundError).message).toContain(sid);
		}
	});

	it("passes through template with full details", async () => {
		const template = buildTemplate({
			sid: "HX9999999999999999999999999999999" as ContentSid,
			friendlyName: "detailed_template",
			language: "es",
			contentType: "twilio/text",
			approvalStatus: "pending",
			types: {
				"twilio/text": {
					body: "Hola {{1}}, tu código es {{2}}",
				},
			},
		});
		const templatePort = buildTemplatePort({
			getTemplate: vi.fn().mockResolvedValue(template),
		});

		const getTemplate = createGetTemplate({ templatePort });

		const result = await getTemplate({
			sid: "HX9999999999999999999999999999999" as ContentSid,
		});

		expect(result.friendlyName).toBe("detailed_template");
		expect(result.language).toBe("es");
		expect(result.approvalStatus).toBe("pending");
		expect(result.types?.["twilio/text"]?.body).toBe(
			"Hola {{1}}, tu código es {{2}}",
		);
	});
});
