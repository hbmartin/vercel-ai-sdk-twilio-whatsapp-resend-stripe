import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	mapTwilioContentToTemplate,
	mapV2ContentToTemplate,
} from "@/modules/whatsapp/infrastructure/twilio/content-types/template-mapper";

const mockLogger = vi.hoisted(() => ({
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
}));

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: () => mockLogger,
}));

beforeEach(() => {
	vi.clearAllMocks();
});

const BASE_DATES = {
	dateCreated: new Date("2024-01-01"),
	dateUpdated: new Date("2024-01-02"),
};

const SID = "HX1234567890abcdef1234567890abcdef";

const buildContentInstance = (overrides = {}) =>
	({
		sid: SID,
		friendlyName: "test_template",
		language: "en",
		types: { "twilio/text": { body: "Hello" } },
		...BASE_DATES,
		...overrides,
	}) as Parameters<typeof mapTwilioContentToTemplate>[0];

const buildV2ContentInstance = (overrides = {}) =>
	({
		sid: SID,
		friendlyName: "test_template",
		language: "en",
		types: { "twilio/text": { body: "Hello" } },
		approvalRequests: {},
		...BASE_DATES,
		...overrides,
	}) as Parameters<typeof mapV2ContentToTemplate>[0];

describe("mapTwilioContentToTemplate", () => {
	it("maps a basic text content instance", () => {
		const template = mapTwilioContentToTemplate(buildContentInstance());

		expect(template.sid).toBe(SID);
		expect(template.friendlyName).toBe("test_template");
		expect(template.language).toBe("en");
		expect(template.body).toBe("Hello");
		expect(template.contentType).toBe("twilio/text");
		expect(template.approvalStatus).toBe("draft");
	});

	it("maps content with approval info", () => {
		const approval = {
			whatsapp: {
				status: "approved",
				category: "UTILITY",
			},
		} as Parameters<typeof mapTwilioContentToTemplate>[1];

		const template = mapTwilioContentToTemplate(
			buildContentInstance(),
			approval,
		);

		expect(template.approvalStatus).toBe("approved");
		expect(template.category).toBe("UTILITY");
	});

	it("maps content with rejection reason", () => {
		const approval = {
			whatsapp: {
				status: "rejected",
				category: "MARKETING",
				rejection_reason: "Contains disallowed content",
			},
		} as Parameters<typeof mapTwilioContentToTemplate>[1];

		const template = mapTwilioContentToTemplate(
			buildContentInstance(),
			approval,
		);

		expect(template.approvalStatus).toBe("rejected");
		expect(template.rejectionReason).toBe("Contains disallowed content");
	});

	it("maps content with buttons", () => {
		const template = mapTwilioContentToTemplate(
			buildContentInstance({
				types: {
					"twilio/call-to-action": {
						body: "Visit us",
						actions: [
							{ type: "URL", title: "Visit", url: "https://example.com" },
						],
					},
				},
			}),
		);

		expect(template.contentType).toBe("twilio/call-to-action");
		expect(template.buttons).toBeDefined();
		expect(template.buttons).toHaveLength(1);
	});

	it("maps content with flow data", () => {
		const template = mapTwilioContentToTemplate(
			buildContentInstance({
				types: {
					"whatsapp/flows": {
						body: "Start flow",
						actions: [
							{
								flow_id: "flow_1",
								flow_token: "tok_1",
								title: "Open",
							},
						],
					},
				},
			}),
		);

		expect(template.contentType).toBe("whatsapp/flows");
		expect(template.flow).toEqual({
			flowId: "flow_1",
			flowToken: "tok_1",
			buttonText: "Open",
		});
	});

	it("maps content with catalog details", () => {
		const template = mapTwilioContentToTemplate(
			buildContentInstance({
				types: {
					"twilio/catalog": {
						body: "Browse catalog",
						catalog_id: "cat_1",
						title: "Products",
					},
				},
			}),
		);

		expect(template.contentType).toBe("twilio/catalog");
		expect(template.catalogId).toBe("cat_1");
		expect(template.catalogTitle).toBe("Products");
	});

	it("maps content with list-picker items", () => {
		const template = mapTwilioContentToTemplate(
			buildContentInstance({
				types: {
					"twilio/list-picker": {
						body: "Choose",
						button: "Select",
						items: [{ item: "Option A", id: "a" }],
					},
				},
			}),
		);

		expect(template.contentType).toBe("twilio/list-picker");
		expect(template.listItems).toHaveLength(1);
		expect(template.listPickerButton).toBe("Select");
	});

	it("maps content with card and media", () => {
		const template = mapTwilioContentToTemplate(
			buildContentInstance({
				types: {
					"twilio/card": {
						title: "Card Title",
						body: "Card body",
						media: ["https://example.com/image.png"],
					},
				},
			}),
		);

		expect(template.contentType).toBe("twilio/card");
		expect(template.header).toBe("Card Title");
	});

	it("maps content with carousel cards", () => {
		const template = mapTwilioContentToTemplate(
			buildContentInstance({
				types: {
					"twilio/carousel": {
						body: "Swipe cards",
						cards: [
							{ title: "Card 1", body: "First" },
							{ title: "Card 2", body: "Second" },
						],
					},
				},
			}),
		);

		expect(template.contentType).toBe("twilio/carousel");
		expect(template.cards).toHaveLength(2);
	});

	it("extracts variables from body", () => {
		const template = mapTwilioContentToTemplate(
			buildContentInstance({
				types: {
					"twilio/text": { body: "Hello {{1}}, your code is {{2}}" },
				},
			}),
		);

		expect(template.variables).toHaveLength(2);
	});
});

describe("mapV2ContentToTemplate", () => {
	it("maps a basic v2 content instance", () => {
		const template = mapV2ContentToTemplate(buildV2ContentInstance());

		expect(template.sid).toBe(SID);
		expect(template.friendlyName).toBe("test_template");
		expect(template.body).toBe("Hello");
	});

	it("extracts approval from v2 approvalRequests", () => {
		const template = mapV2ContentToTemplate(
			buildV2ContentInstance({
				approvalRequests: {
					whatsapp: {
						status: "approved",
						category: "MARKETING",
					},
				},
			}),
		);

		expect(template.approvalStatus).toBe("approved");
		expect(template.category).toBe("MARKETING");
	});

	it("logs warning when types fail schema validation", () => {
		mapV2ContentToTemplate(
			buildV2ContentInstance({
				types: "invalid-types",
			}),
		);

		expect(mockLogger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "twilio.content.parse-failed",
				details: expect.objectContaining({
					sid: SID,
				}),
			}),
		);
	});

	it("uses empty types when schema parsing fails", () => {
		const template = mapV2ContentToTemplate(
			buildV2ContentInstance({
				types: "invalid-types",
			}),
		);

		expect(template.body).toBe("");
		expect(template.contentType).toBe("twilio/text");
	});
});
