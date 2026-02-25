import type { ContentInstance } from "twilio/lib/rest/content/v1/content";
import type { ContentAndApprovalsInstance } from "twilio/lib/rest/content/v2/contentAndApprovals";
import { describe, expect, it } from "vitest";
import { buildTwilioContentTypes } from "@/modules/whatsapp/infrastructure/twilio/content-types/build-content-types";
import { TwilioQuickReplyContentSchema } from "@/modules/whatsapp/infrastructure/twilio/content-types/schemas";
import {
	mapTwilioContentToTemplate,
	mapV2ContentToTemplate,
} from "@/modules/whatsapp/infrastructure/twilio/content-types/template-mapper";

/**
 * Helper to create a mock ContentInstance with the given types.
 */
function createMockContentInstance(
	types: Record<string, unknown>,
	overrides: Partial<ContentInstance> = {},
): ContentInstance {
	return {
		sid: "HX1234567890abcdef1234567890abcdef",
		friendlyName: "test_template",
		language: "en",
		types,
		dateCreated: new Date("2024-01-01"),
		dateUpdated: new Date("2024-01-01"),
		...overrides,
	} as ContentInstance;
}

/**
 * Helper to create a mock ContentAndApprovalsInstance with the given types.
 */
function createMockV2ContentInstance(
	types: Record<string, unknown>,
	overrides: Partial<ContentAndApprovalsInstance> = {},
): ContentAndApprovalsInstance {
	return {
		sid: "HX1234567890abcdef1234567890abcdef",
		friendlyName: "test_template",
		language: "en",
		types,
		dateCreated: new Date("2024-01-01"),
		dateUpdated: new Date("2024-01-01"),
		approvalRequests: {},
		...overrides,
	} as ContentAndApprovalsInstance;
}

describe("twilio-content-types", () => {
	describe("primary content type selection", () => {
		it("selects twilio/carousel over other types when present", () => {
			const content = createMockContentInstance({
				"twilio/text": { body: "text body" },
				"twilio/carousel": { body: "carousel body", cards: [] },
				"twilio/card": { body: "card body" },
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.contentType).toBe("twilio/carousel");
		});

		it("selects whatsapp/flows over other rich types when present", () => {
			const content = createMockContentInstance({
				"whatsapp/flows": {
					body: "flow body",
					actions: [
						{
							type: "FLOW",
							flow_id: "flow-123",
							flow_token: "token-123",
							title: "Start",
						},
					],
				},
				"twilio/carousel": { body: "carousel body", cards: [] },
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.contentType).toBe("whatsapp/flows");
		});

		it("selects twilio/catalog over other non-flow rich types", () => {
			const content = createMockContentInstance({
				"twilio/catalog": {
					body: "catalog body",
					catalog_id: "catalog-123",
				},
				"twilio/carousel": { body: "carousel body", cards: [] },
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.contentType).toBe("twilio/catalog");
		});

		it("selects twilio/card over lower priority types", () => {
			const content = createMockContentInstance({
				"twilio/text": { body: "text body" },
				"twilio/card": { body: "card body" },
				"twilio/call-to-action": { body: "cta body", actions: [] },
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.contentType).toBe("twilio/card");
		});

		it("selects whatsapp/card over twilio/list-picker", () => {
			const content = createMockContentInstance({
				"twilio/text": { body: "text body" },
				"whatsapp/card": { body: "wa card body" },
				"twilio/list-picker": {
					body: "list body",
					button: "Select",
					items: [],
				},
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.contentType).toBe("whatsapp/card");
		});

		it("selects twilio/list-picker over twilio/call-to-action", () => {
			const content = createMockContentInstance({
				"twilio/text": { body: "text body" },
				"twilio/list-picker": {
					body: "list body",
					button: "Select",
					items: [{ item: "Item 1", id: "1" }],
				},
				"twilio/call-to-action": { body: "cta body", actions: [] },
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.contentType).toBe("twilio/list-picker");
		});

		it("selects twilio/call-to-action over twilio/quick-reply", () => {
			const content = createMockContentInstance({
				"twilio/text": { body: "text body" },
				"twilio/call-to-action": { body: "cta body", actions: [] },
				"twilio/quick-reply": { body: "qr body", actions: [] },
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.contentType).toBe("twilio/call-to-action");
		});

		it("selects twilio/quick-reply over twilio/text", () => {
			const content = createMockContentInstance({
				"twilio/text": { body: "text body" },
				"twilio/quick-reply": { body: "qr body", actions: [] },
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.contentType).toBe("twilio/quick-reply");
		});

		it("falls back to twilio/text when no rich types present", () => {
			const content = createMockContentInstance({
				"twilio/text": { body: "text body" },
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.contentType).toBe("twilio/text");
		});

		it("works with v2 ContentAndApprovalsInstance", () => {
			const content = createMockV2ContentInstance({
				"twilio/card": { body: "card body" },
				"twilio/text": { body: "text body" },
			});

			const result = mapV2ContentToTemplate(content);

			expect(result.contentType).toBe("twilio/card");
		});
	});

	describe("body extraction with fallback", () => {
		it("extracts body from primary content type", () => {
			const content = createMockContentInstance({
				"twilio/card": { title: "Card Title", body: "This is the card body" },
				"twilio/text": { body: "This is the text body" },
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.body).toBe("This is the card body");
		});

		it("falls back to next highest priority type when primary has no body", () => {
			const content = createMockContentInstance({
				"twilio/carousel": { cards: [{ body: "Card 1" }] },
				"twilio/card": { body: "Card fallback body" },
				"twilio/text": { body: "Text fallback body" },
			});

			// carousel primary type is empty string body, falls back to cards[0].body
			const result = mapTwilioContentToTemplate(content);

			expect(result.body).toBe("Card 1");
		});

		it("extracts body from list-picker correctly", () => {
			const content = createMockContentInstance({
				"twilio/list-picker": {
					body: "Please select an option",
					button: "Choose",
					items: [{ item: "Option 1", id: "opt1" }],
				},
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.contentType).toBe("twilio/list-picker");
			expect(result.body).toBe("Please select an option");
		});

		it("falls back to twilio/text body when list-picker has empty body", () => {
			// When list-picker is primary (no higher priority types) but has empty body,
			// it falls back to twilio/text for body extraction
			const content = createMockContentInstance({
				"twilio/list-picker": {
					body: "",
					button: "Choose",
					items: [{ item: "Option 1", id: "opt1" }],
				},
				"twilio/text": { body: "Text body for fallback" },
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.contentType).toBe("twilio/list-picker");
			expect(result.body).toBe("Text body for fallback");
		});

		it("respects RICH_CONTENT_TYPE_PRIORITY order for fallback", () => {
			// When list-picker has no body, should try carousel, card, whatsapp/card first
			// then call-to-action before quick-reply
			const content = createMockContentInstance({
				"twilio/list-picker": { body: "", button: "Choose", items: [] },
				"twilio/quick-reply": { body: "quick reply body", actions: [] },
				"twilio/call-to-action": { body: "cta body", actions: [] },
			});

			const result = mapTwilioContentToTemplate(content);

			// Should get call-to-action body (higher priority) before quick-reply
			expect(result.body).toBe("cta body");
		});

		it("falls back to twilio/text as last resort", () => {
			const content = createMockContentInstance({
				"twilio/card": { title: "Title only" },
				"twilio/text": { body: "Text fallback" },
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.body).toBe("Text fallback");
		});

		it("returns empty string when no body found anywhere", () => {
			const content = createMockContentInstance({
				"twilio/card": { title: "Title only" },
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.body).toBe("");
		});

		it("extracts carousel body from first card when main body is missing", () => {
			const content = createMockContentInstance({
				"twilio/carousel": {
					cards: [{ title: "First Card", body: "First card body" }],
				},
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.body).toBe("First card body");
		});

		it("extracts body from whatsapp/flows content", () => {
			const content = createMockContentInstance({
				"whatsapp/flows": {
					body: "Flow body",
					actions: [
						{
							type: "FLOW",
							flow_id: "flow-123",
							flow_token: "token-123",
							title: "Start",
						},
					],
				},
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.contentType).toBe("whatsapp/flows");
			expect(result.body).toBe("Flow body");
		});

		it("extracts body from twilio/catalog content", () => {
			const content = createMockContentInstance({
				"twilio/catalog": {
					body: "Catalog body",
					catalog_id: "catalog-123",
				},
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.contentType).toBe("twilio/catalog");
			expect(result.body).toBe("Catalog body");
		});
	});

	describe("template mapping for flows and catalog", () => {
		it("maps flow details from whatsapp/flows content", () => {
			const content = createMockContentInstance({
				"whatsapp/flows": {
					body: "Flow body",
					actions: [
						{
							type: "FLOW",
							flow_id: "flow-123",
							flow_token: "token-123",
							title: "Start",
							first_page_id: "page-1",
						},
					],
					media: "https://example.com/flow.png",
					subtitle: "Flow subtitle",
				},
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.flow).toEqual({
				flowId: "flow-123",
				flowToken: "token-123",
				buttonText: "Start",
				firstPageId: "page-1",
				mediaUrl: "https://example.com/flow.png",
				subtitle: "Flow subtitle",
			});
		});

		it("maps catalog details from twilio/catalog content", () => {
			const content = createMockContentInstance({
				"twilio/catalog": {
					body: "Catalog body",
					catalog_id: "catalog-123",
					title: "Catalog title",
					subtitle: "Catalog subtitle",
					thumbnail_item_id: "thumb-1",
					items: [
						{ id: "item-1", section_title: "Featured" },
						{ id: "item-2" },
					],
					dynamic_items: "{{dynamic_items}}",
				},
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.catalogId).toBe("catalog-123");
			expect(result.catalogTitle).toBe("Catalog title");
			expect(result.catalogSubtitle).toBe("Catalog subtitle");
			expect(result.catalogThumbnailItemId).toBe("thumb-1");
			expect(result.catalogDynamicItemsPlaceholder).toBe("{{dynamic_items}}");
			expect(result.catalogStaticItems).toEqual([
				{ id: "item-1", sectionTitle: "Featured" },
				{ id: "item-2" },
			]);
		});
	});

	describe("buildTwilioContentTypes", () => {
		describe("twilio/list-picker", () => {
			it("builds list-picker with required list items", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/list-picker",
					body: "Select an item",
					listItems: [{ item: "Option 1", id: "opt1" }],
					listPickerButton: "Choose",
				});

				expect(result).toEqual({
					"twilio/list-picker": {
						body: "Select an item",
						button: "Choose",
						items: [{ item: "Option 1", id: "opt1" }],
					},
				});
			});

			it("builds list-picker with multiple items", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/list-picker",
					body: "Select an item",
					listItems: [
						{ item: "Option 1", id: "opt1" },
						{ item: "Option 2", id: "opt2", description: "Second option" },
						{ item: "Option 3", id: "opt3" },
					],
					listPickerButton: "Make Selection",
				});

				const listPicker = result["twilio/list-picker"] as {
					body: string;
					button: string;
					items: Array<{ item: string; id: string; description?: string }>;
				};

				expect(listPicker.items).toHaveLength(3);
				expect(listPicker.items[1].description).toBe("Second option");
			});

			it("uses default button text when not provided", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/list-picker",
					body: "Select an item",
					listItems: [{ item: "Option 1", id: "opt1" }],
				});

				const listPicker = result["twilio/list-picker"] as {
					button: string;
				};

				expect(listPicker.button).toBe("Select");
			});

			it("preserves item descriptions when present", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/list-picker",
					body: "Select an item",
					listItems: [
						{ item: "Option 1", id: "opt1", description: "First description" },
					],
				});

				const listPicker = result["twilio/list-picker"] as {
					items: Array<{ description?: string }>;
				};

				expect(listPicker.items[0].description).toBe("First description");
			});

			it("omits description when not provided", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/list-picker",
					body: "Select an item",
					listItems: [{ item: "Option 1", id: "opt1" }],
				});

				const listPicker = result["twilio/list-picker"] as {
					items: Array<{ item: string; id: string; description?: string }>;
				};

				expect(listPicker.items[0]).not.toHaveProperty("description");
			});

			it("throws error when list items exceed 10", () => {
				const elevenItems = Array.from({ length: 11 }, (_, i) => ({
					item: `Option ${i + 1}`,
					id: `opt${i + 1}`,
				})) as [
					{ item: string; id: string },
					...{ item: string; id: string }[],
				];

				expect(() =>
					buildTwilioContentTypes({
						contentType: "twilio/list-picker",
						body: "Select an item",
						listItems: elevenItems,
					}),
				).toThrow(
					"twilio/list-picker payload requires 1-10 list items, but received 11",
				);
			});

			it("allows exactly 10 list items", () => {
				const tenItems = Array.from({ length: 10 }, (_, i) => ({
					item: `Option ${i + 1}`,
					id: `opt${i + 1}`,
				})) as [
					{ item: string; id: string },
					...{ item: string; id: string }[],
				];

				const result = buildTwilioContentTypes({
					contentType: "twilio/list-picker",
					body: "Select an item",
					listItems: tenItems,
				});

				const listPicker = result["twilio/list-picker"] as {
					items: Array<{ item: string; id: string }>;
				};

				expect(listPicker.items).toHaveLength(10);
			});

			it("includes variables when provided", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/list-picker",
					body: "Hello {{1}}, select an item",
					listItems: [{ item: "Option 1", id: "opt1" }],
					variables: [{ index: 1, exampleValue: "John" }],
				});

				const listPicker = result["twilio/list-picker"] as {
					body: string;
					variables: Record<string, string>;
				};

				expect(listPicker.variables).toEqual({ "1": "John" });
			});
		});

		describe("twilio/text", () => {
			it("builds text content with body only", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/text",
					body: "Hello world",
				});

				expect(result).toEqual({
					"twilio/text": {
						body: "Hello world",
					},
				});
			});

			it("includes variables when provided", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/text",
					body: "Hello {{1}}, your order {{2}} is ready",
					variables: [
						{ index: 1, exampleValue: "John" },
						{ index: 2, exampleValue: "12345" },
					],
				});

				expect(result).toEqual({
					"twilio/text": {
						body: "Hello {{1}}, your order {{2}} is ready",
						variables: {
							"1": "John",
							"2": "12345",
						},
					},
				});
			});

			it("uses placeholder when variable has no example value", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/text",
					body: "Hello {{1}}",
					variables: [{ index: 1 }],
				});

				const text = result["twilio/text"] as {
					variables: Record<string, string>;
				};

				expect(text.variables["1"]).toBe("{{1}}");
			});
		});

		describe("twilio/call-to-action", () => {
			it("builds call-to-action with buttons", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/call-to-action",
					body: "Visit our website",
					buttons: [
						{ type: "URL", text: "Open Website", url: "https://example.com" },
					],
				});

				expect(result).toEqual({
					"twilio/call-to-action": {
						body: "Visit our website",
						actions: [
							{
								type: "URL",
								title: "Open Website",
								url: "https://example.com",
							},
						],
					},
				});
			});

			it("includes variables when provided", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/call-to-action",
					body: "Hello {{1}}, visit our website",
					buttons: [
						{ type: "URL", text: "Open Website", url: "https://example.com" },
					],
					variables: [{ index: 1, exampleValue: "John" }],
				});

				expect(result).toEqual({
					"twilio/call-to-action": {
						body: "Hello {{1}}, visit our website",
						actions: [
							{
								type: "URL",
								title: "Open Website",
								url: "https://example.com",
							},
						],
						variables: { "1": "John" },
					},
				});
			});
		});

		describe("twilio/quick-reply", () => {
			it("builds quick-reply with quickReplies", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/quick-reply",
					body: "Choose an option",
					quickReplies: ["Yes", "No", "Maybe"],
				});

				const quickReply = result["twilio/quick-reply"] as {
					body: string;
					actions: Array<{ type: string; title: string }>;
				};

				expect(quickReply.actions).toHaveLength(3);
				expect(quickReply.actions[0]).toEqual({
					type: "QUICK_REPLY",
					title: "Yes",
				});
			});

			it("falls back to buttons when quickReplies not provided", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/quick-reply",
					body: "Choose an option",
					buttons: [{ type: "QUICK_REPLY", text: "OK" }],
				});

				const quickReply = result["twilio/quick-reply"] as {
					actions: Array<{ type: string; title: string }>;
				};

				expect(quickReply.actions[0].title).toBe("OK");
			});

			it("builds quick-reply with maximum 10 actions", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/quick-reply",
					body: "Choose an option",
					quickReplies: Array.from({ length: 10 }, (_, i) => `Option ${i + 1}`),
				});

				const quickReply = result["twilio/quick-reply"] as {
					actions: Array<{ type: string; title: string }>;
				};

				expect(quickReply.actions).toHaveLength(10);
			});

			it("throws error when actions exceed 10", () => {
				expect(() =>
					buildTwilioContentTypes({
						contentType: "twilio/quick-reply",
						body: "Choose an option",
						quickReplies: Array.from(
							{ length: 11 },
							(_, i) => `Option ${i + 1}`,
						),
					}),
				).toThrow(
					"twilio/quick-reply payload requires 1-10 actions, but received 11",
				);
			});

			it("throws error when quickReplies is empty array", () => {
				expect(() =>
					buildTwilioContentTypes({
						contentType: "twilio/quick-reply",
						body: "Choose an option",
						quickReplies: [],
					} as Parameters<typeof buildTwilioContentTypes>[0]),
				).toThrow(
					"twilio/quick-reply payload requires at least one action (quickReplies or buttons must be provided)",
				);
			});

			it("throws error when buttons is empty array", () => {
				expect(() =>
					buildTwilioContentTypes({
						contentType: "twilio/quick-reply",
						body: "Choose an option",
						buttons: [],
					} as Parameters<typeof buildTwilioContentTypes>[0]),
				).toThrow(
					"twilio/quick-reply payload requires at least one action (quickReplies or buttons must be provided)",
				);
			});

			it("includes variables when provided", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/quick-reply",
					body: "Hello {{1}}, choose an option",
					quickReplies: ["Yes", "No"],
					variables: [{ index: 1, exampleValue: "John" }],
				});

				const quickReply = result["twilio/quick-reply"] as {
					body: string;
					actions: Array<{ type: string; title: string }>;
					variables: Record<string, string>;
				};

				expect(quickReply.variables).toEqual({ "1": "John" });
			});

			it("passes button id through when using buttons path", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/quick-reply",
					body: "Do you consent?",
					buttons: [
						{
							type: "QUICK_REPLY",
							text: "Yes, I'm interested",
							id: "intro:consent:accept",
						},
						{
							type: "QUICK_REPLY",
							text: "Not right now",
							id: "intro:consent:decline_no",
						},
					],
				});

				const quickReply = result["twilio/quick-reply"] as {
					actions: Array<{ type: string; title: string; id?: string }>;
				};

				expect(quickReply.actions[0]).toEqual({
					type: "QUICK_REPLY",
					title: "Yes, I'm interested",
					id: "intro:consent:accept",
				});
				expect(quickReply.actions[1]).toEqual({
					type: "QUICK_REPLY",
					title: "Not right now",
					id: "intro:consent:decline_no",
				});
			});

			it("omits id field when button has no id", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/quick-reply",
					body: "Choose",
					buttons: [{ type: "QUICK_REPLY", text: "OK" }],
				});

				const quickReply = result["twilio/quick-reply"] as {
					actions: Array<{ type: string; title: string; id?: string }>;
				};

				expect(quickReply.actions[0]).toEqual({
					type: "QUICK_REPLY",
					title: "OK",
				});
				expect(quickReply.actions[0]).not.toHaveProperty("id");
			});
		});

		describe("twilio/card", () => {
			it("builds card with all optional fields", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/card",
					body: "Card content",
					header: "Card Title",
					media: { type: "image", url: "https://example.com/image.jpg" },
					buttons: [
						{ type: "URL", text: "Learn More", url: "https://example.com" },
					],
				});

				expect(result).toEqual({
					"twilio/card": {
						title: "Card Title",
						body: "Card content",
						media: ["https://example.com/image.jpg"],
						actions: [
							{ type: "URL", title: "Learn More", url: "https://example.com" },
						],
					},
				});
			});

			it("omits optional fields when not provided", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/card",
					body: "Card content only",
				});

				expect(result).toEqual({
					"twilio/card": {
						body: "Card content only",
					},
				});
			});

			it("includes variables when provided", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/card",
					body: "Hello {{1}}, check out our card",
					variables: [{ index: 1, exampleValue: "John" }],
				});

				const card = result["twilio/card"] as {
					body: string;
					variables: Record<string, string>;
				};

				expect(card.variables).toEqual({ "1": "John" });
			});
		});

		describe("whatsapp/card", () => {
			it("builds whatsapp card with text header", () => {
				const result = buildTwilioContentTypes({
					contentType: "whatsapp/card",
					body: "Card body",
					header: "Header Text",
					footer: "Footer text",
				});

				expect(result).toEqual({
					"whatsapp/card": {
						header: { type: "text", text: "Header Text" },
						body: "Card body",
						footer: "Footer text",
					},
				});
			});

			it("builds whatsapp card with media header", () => {
				const result = buildTwilioContentTypes({
					contentType: "whatsapp/card",
					body: "Card body",
					media: { type: "image", url: "https://example.com/image.jpg" },
					footer: "Footer text",
				});

				expect(result).toEqual({
					"whatsapp/card": {
						header: { type: "image", url: "https://example.com/image.jpg" },
						body: "Card body",
						footer: "Footer text",
					},
				});
			});

			it("builds whatsapp card without header or media", () => {
				const result = buildTwilioContentTypes({
					contentType: "whatsapp/card",
					body: "Card body only",
				});

				expect(result).toEqual({
					"whatsapp/card": {
						body: "Card body only",
					},
				});
			});

			it("throws error when both header and media are provided", () => {
				expect(() =>
					buildTwilioContentTypes({
						contentType: "whatsapp/card",
						body: "Card body",
						header: "Text Header",
						media: { type: "image", url: "https://example.com/image.jpg" },
					} as Parameters<typeof buildTwilioContentTypes>[0]),
				).toThrow(
					"whatsapp/card allows exactly one header type: text header OR media, but not both",
				);
			});

			it("includes variables when provided", () => {
				const result = buildTwilioContentTypes({
					contentType: "whatsapp/card",
					body: "Hello {{1}}, your order {{2}} is ready",
					variables: [
						{ index: 1, exampleValue: "John" },
						{ index: 2, exampleValue: "12345" },
					],
				});

				const card = result["whatsapp/card"] as {
					body: string;
					variables: Record<string, string>;
				};

				expect(card.variables).toEqual({ "1": "John", "2": "12345" });
			});
		});

		describe("twilio/carousel", () => {
			it("builds carousel with cards", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/carousel",
					body: "Check out these options",
					cards: [
						{
							title: "Card 1",
							body: "First card",
							media: { type: "image", url: "https://example.com/1.jpg" },
							buttons: [
								{ type: "URL", text: "View", url: "https://example.com/1" },
							],
						},
						{
							title: "Card 2",
							body: "Second card",
						},
					],
				});

				const carousel = result["twilio/carousel"] as {
					body: string;
					cards: Array<{
						title?: string;
						body?: string;
						media?: string[];
						actions?: Array<{ type: string; title: string; url?: string }>;
					}>;
				};

				expect(carousel.body).toBe("Check out these options");
				expect(carousel.cards).toHaveLength(2);
				expect(carousel.cards[0].title).toBe("Card 1");
				expect(carousel.cards[0].media).toEqual(["https://example.com/1.jpg"]);
				expect(carousel.cards[0].actions).toHaveLength(1);
				expect(carousel.cards[1].title).toBe("Card 2");
				expect(carousel.cards[1]).not.toHaveProperty("media");
			});

			it("includes variables when provided", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/carousel",
					body: "Hello {{1}}, check out these options",
					cards: [{ title: "Card 1", body: "First card" }],
					variables: [{ index: 1, exampleValue: "John" }],
				});

				const carousel = result["twilio/carousel"] as {
					body: string;
					variables: Record<string, string>;
				};

				expect(carousel.variables).toEqual({ "1": "John" });
			});
		});

		describe("whatsapp/flows", () => {
			it("builds flow content with flat structure per Twilio API spec", () => {
				const result = buildTwilioContentTypes({
					contentType: "whatsapp/flows",
					body: "Flow body",
					flow: {
						flowId: "flow-123",
						flowToken: "token-123",
						buttonText: "Start",
						firstPageId: "page-1",
						mediaUrl: "https://example.com/flow.png",
						subtitle: "Flow subtitle",
					},
				});

				expect(result).toEqual({
					"whatsapp/flows": {
						body: "Flow body",
						buttonText: "Start",
						flowId: "flow-123",
						flowToken: "token-123",
						flowFirstPageId: "page-1",
						mediaUrl: "https://example.com/flow.png",
						subtitle: "Flow subtitle",
					},
				});
			});

			it("omits optional fields when not provided", () => {
				const result = buildTwilioContentTypes({
					contentType: "whatsapp/flows",
					body: "Flow body",
					flow: {
						flowId: "flow-123",
						flowToken: "token-123",
						buttonText: "Start",
					},
				});

				expect(result).toEqual({
					"whatsapp/flows": {
						body: "Flow body",
						buttonText: "Start",
						flowId: "flow-123",
						flowToken: "token-123",
					},
				});
			});

			it("includes variables when provided", () => {
				const result = buildTwilioContentTypes({
					contentType: "whatsapp/flows",
					body: "Hello {{1}}, start the flow",
					flow: {
						flowId: "flow-123",
						flowToken: "token-123",
						buttonText: "Start",
					},
					variables: [{ index: 1, exampleValue: "John" }],
				});

				const flows = result["whatsapp/flows"] as {
					body: string;
					variables: Record<string, string>;
				};

				expect(flows.variables).toEqual({ "1": "John" });
			});
		});

		describe("twilio/catalog", () => {
			it("builds catalog content with required catalogId", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/catalog",
					body: "Catalog body",
					catalogId: "catalog-123",
				});

				expect(result).toEqual({
					"twilio/catalog": {
						body: "Catalog body",
						catalog_id: "catalog-123",
					},
				});
			});

			it("builds catalog content with all optional fields", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/catalog",
					body: "Catalog body",
					catalogId: "catalog-123",
					catalogTitle: "Catalog title",
					catalogSubtitle: "Catalog subtitle",
					catalogThumbnailItemId: "thumb-1",
					catalogStaticItems: [
						{ id: "item-1", sectionTitle: "Featured" },
						{ id: "item-2" },
					],
					catalogDynamicItemsPlaceholder: "{{dynamic_items}}",
				});

				expect(result).toEqual({
					"twilio/catalog": {
						body: "Catalog body",
						catalog_id: "catalog-123",
						title: "Catalog title",
						subtitle: "Catalog subtitle",
						thumbnail_item_id: "thumb-1",
						items: [
							{ id: "item-1", section_title: "Featured" },
							{ id: "item-2" },
						],
						dynamic_items: "{{dynamic_items}}",
					},
				});
			});

			it("includes variables when provided", () => {
				const result = buildTwilioContentTypes({
					contentType: "twilio/catalog",
					body: "Hello {{1}}, browse our catalog",
					catalogId: "catalog-123",
					variables: [{ index: 1, exampleValue: "John" }],
				});

				const catalog = result["twilio/catalog"] as {
					body: string;
					variables: Record<string, string>;
				};

				expect(catalog.variables).toEqual({ "1": "John" });
			});
		});
	});

	describe("media type inference from URL", () => {
		describe("twilio/card media", () => {
			it("infers image type for image file extensions", () => {
				const imageExtensions = [".jpg", ".jpeg", ".png", ".gif", ".webp"];
				for (const ext of imageExtensions) {
					const content = createMockContentInstance({
						"twilio/card": {
							body: "Card with image",
							media: [`https://example.com/media/photo${ext}`],
						},
					});

					const result = mapTwilioContentToTemplate(content);

					expect(result.media?.type).toBe("image");
					expect(result.media?.url).toBe(
						`https://example.com/media/photo${ext}`,
					);
				}
			});

			it("infers video type for video file extensions", () => {
				const videoExtensions = [
					".mp4",
					".mov",
					".avi",
					".webm",
					".mkv",
					".3gp",
				];
				for (const ext of videoExtensions) {
					const content = createMockContentInstance({
						"twilio/card": {
							body: "Card with video",
							media: [`https://example.com/media/clip${ext}`],
						},
					});

					const result = mapTwilioContentToTemplate(content);

					expect(result.media?.type).toBe("video");
					expect(result.media?.url).toBe(
						`https://example.com/media/clip${ext}`,
					);
				}
			});

			it("infers document type for document file extensions", () => {
				const docExtensions = [
					".pdf",
					".doc",
					".docx",
					".ppt",
					".pptx",
					".xls",
					".xlsx",
					".txt",
					".csv",
				];
				for (const ext of docExtensions) {
					const content = createMockContentInstance({
						"twilio/card": {
							body: "Card with document",
							media: [`https://example.com/files/report${ext}`],
						},
					});

					const result = mapTwilioContentToTemplate(content);

					expect(result.media?.type).toBe("document");
					expect(result.media?.url).toBe(
						`https://example.com/files/report${ext}`,
					);
				}
			});

			it("defaults to image for unknown extensions", () => {
				const content = createMockContentInstance({
					"twilio/card": {
						body: "Card with unknown media",
						media: ["https://example.com/media/file.xyz"],
					},
				});

				const result = mapTwilioContentToTemplate(content);

				expect(result.media?.type).toBe("image");
			});

			it("defaults to image for URLs without extension", () => {
				const content = createMockContentInstance({
					"twilio/card": {
						body: "Card with no extension URL",
						media: ["https://example.com/media/file"],
					},
				});

				const result = mapTwilioContentToTemplate(content);

				expect(result.media?.type).toBe("image");
			});

			it("handles URLs with query parameters", () => {
				const content = createMockContentInstance({
					"twilio/card": {
						body: "Card with query params",
						media: ["https://example.com/media/video.mp4?token=abc123"],
					},
				});

				const result = mapTwilioContentToTemplate(content);

				expect(result.media?.type).toBe("video");
			});

			it("handles case-insensitive extensions", () => {
				const content = createMockContentInstance({
					"twilio/card": {
						body: "Card with uppercase extension",
						media: ["https://example.com/media/VIDEO.MP4"],
					},
				});

				const result = mapTwilioContentToTemplate(content);

				expect(result.media?.type).toBe("video");
			});
		});

		describe("twilio/carousel card media", () => {
			it("infers media type for carousel card media", () => {
				const content = createMockContentInstance({
					"twilio/carousel": {
						body: "Carousel with mixed media",
						cards: [
							{
								title: "Image Card",
								body: "Has image",
								media: ["https://example.com/image.jpg"],
							},
							{
								title: "Video Card",
								body: "Has video",
								media: ["https://example.com/video.mp4"],
							},
							{
								title: "Doc Card",
								body: "Has doc",
								media: ["https://example.com/report.pdf"],
							},
						],
					},
				});

				const result = mapTwilioContentToTemplate(content);

				expect(result.cards?.[0].media?.type).toBe("image");
				expect(result.cards?.[1].media?.type).toBe("video");
				expect(result.cards?.[2].media?.type).toBe("document");
			});
		});

		describe("v2 content", () => {
			it("infers media type for v2 content", () => {
				const content = createMockV2ContentInstance({
					"twilio/card": {
						body: "V2 card with video",
						media: ["https://example.com/media/clip.mov"],
					},
				});

				const result = mapV2ContentToTemplate(content);

				expect(result.media?.type).toBe("video");
			});
		});
	});

	describe("list items extraction", () => {
		it("extracts list items from twilio/list-picker content", () => {
			const content = createMockContentInstance({
				"twilio/list-picker": {
					body: "Select an option",
					button: "Choose",
					items: [
						{ item: "Option 1", id: "opt1" },
						{ item: "Option 2", id: "opt2", description: "Second option" },
					],
				},
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.listItems).toHaveLength(2);
			expect(result.listItems?.[0]).toEqual({ item: "Option 1", id: "opt1" });
			expect(result.listItems?.[1]).toEqual({
				item: "Option 2",
				id: "opt2",
				description: "Second option",
			});
		});

		it("extracts list-picker button text", () => {
			const content = createMockContentInstance({
				"twilio/list-picker": {
					body: "Select an option",
					button: "Make Selection",
					items: [{ item: "Option 1", id: "opt1" }],
				},
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.listPickerButton).toBe("Make Selection");
		});
	});

	describe("TwilioQuickReplyContentSchema validation", () => {
		it("parses valid quick-reply with title only (no id)", () => {
			const content = {
				body: "Choose an option",
				actions: [{ title: "Yes" }, { title: "No" }],
			};

			const result = TwilioQuickReplyContentSchema.safeParse(content);

			expect(result.success).toBe(true);
			if (result.success) {
				expect(result.data.actions).toHaveLength(2);
				expect(result.data.actions?.[0].title).toBe("Yes");
				expect(result.data.actions?.[0].id).toBeUndefined();
			}
		});

		it("parses valid quick-reply with title and optional id", () => {
			const content = {
				body: "Choose an option",
				actions: [
					{ title: "Yes", id: "yes_id" },
					{ title: "No", id: "no_id" },
				],
			};

			const result = TwilioQuickReplyContentSchema.safeParse(content);

			expect(result.success).toBe(true);
			if (result.success) {
				expect(result.data.actions?.[0].title).toBe("Yes");
				expect(result.data.actions?.[0].id).toBe("yes_id");
			}
		});

		it("parses valid quick-reply with title, id, and optional type", () => {
			const content = {
				body: "Choose an option",
				actions: [
					{ type: "QUICK_REPLY", title: "Yes", id: "yes_id" },
					{ type: "QUICK_REPLY", title: "No" },
				],
			};

			const result = TwilioQuickReplyContentSchema.safeParse(content);

			expect(result.success).toBe(true);
			if (result.success) {
				expect(result.data.actions?.[0].type).toBe("QUICK_REPLY");
				expect(result.data.actions?.[0].title).toBe("Yes");
				expect(result.data.actions?.[1].id).toBeUndefined();
			}
		});

		it("fails to parse quick-reply action missing required title", () => {
			const content = {
				body: "Choose an option",
				actions: [{ id: "some_id" }],
			};

			const result = TwilioQuickReplyContentSchema.safeParse(content);

			expect(result.success).toBe(false);
		});

		it("parses quick-reply with empty actions array", () => {
			const content = {
				body: "Choose an option",
				actions: [],
			};

			const result = TwilioQuickReplyContentSchema.safeParse(content);

			expect(result.success).toBe(true);
		});

		it("parses quick-reply without actions field", () => {
			const content = {
				body: "Just a body",
			};

			const result = TwilioQuickReplyContentSchema.safeParse(content);

			expect(result.success).toBe(true);
			if (result.success) {
				expect(result.data.actions).toBeUndefined();
			}
		});
	});

	describe("quick-reply button extraction", () => {
		it("extracts buttons from quick-reply with title only (no id)", () => {
			const content = createMockContentInstance({
				"twilio/quick-reply": {
					body: "Choose an option",
					actions: [{ title: "Yes" }, { title: "No" }, { title: "Maybe" }],
				},
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.buttons).toHaveLength(3);
			expect(result.buttons?.[0]).toEqual({ type: "QUICK_REPLY", text: "Yes" });
			expect(result.buttons?.[1]).toEqual({ type: "QUICK_REPLY", text: "No" });
			expect(result.buttons?.[2]).toEqual({
				type: "QUICK_REPLY",
				text: "Maybe",
			});
		});

		it("extracts buttons from quick-reply with title and id", () => {
			const content = createMockContentInstance({
				"twilio/quick-reply": {
					body: "Choose an option",
					actions: [
						{ title: "Confirm", id: "confirm_id" },
						{ title: "Cancel", id: "cancel_id" },
					],
				},
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.buttons).toHaveLength(2);
			expect(result.buttons?.[0]).toEqual({
				type: "QUICK_REPLY",
				text: "Confirm",
			});
			expect(result.buttons?.[1]).toEqual({
				type: "QUICK_REPLY",
				text: "Cancel",
			});
		});

		it("extracts body from quick-reply content", () => {
			const content = createMockContentInstance({
				"twilio/quick-reply": {
					body: "Please select one",
					actions: [{ title: "Option A" }],
				},
			});

			const result = mapTwilioContentToTemplate(content);

			expect(result.body).toBe("Please select one");
			expect(result.contentType).toBe("twilio/quick-reply");
		});
	});
});
