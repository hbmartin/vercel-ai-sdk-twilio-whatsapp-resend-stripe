import { RestException } from "twilio";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	ConfigurationError,
	ValidationError,
} from "@/modules/kernel/domain/errors";
import type {
	ContentSid,
	CreateTemplateInput,
	TemplateCategory,
} from "@/modules/whatsapp/domain/template";
import { TwilioContentApiError } from "@/modules/whatsapp/domain/template-errors";
import type { WhatsAppNumber } from "@/modules/whatsapp/domain/whatsapp-utils";
import type { TwilioClient } from "@/modules/whatsapp/infrastructure/twilio/twilio-client-factory";
import { createContentTemplateAdapter } from "@/modules/whatsapp/infrastructure/twilio/twilio-content-api-adapter";

const createMockTwilioClient = (): TwilioClient => {
	const mockClient = {
		content: {
			v1: {
				contents: vi.fn().mockReturnValue({
					fetch: vi.fn(),
					remove: vi.fn(),
					approvalFetch: vi.fn().mockReturnValue({
						fetch: vi.fn(),
					}),
					approvalCreate: {
						create: vi.fn(),
					},
				}),
			},
			v2: {
				contentAndApprovals: {
					list: vi.fn(),
				},
			},
		},
		messages: {
			create: vi.fn(),
		},
	} as unknown as TwilioClient;

	(
		mockClient.content.v1.contents as unknown as {
			create: ReturnType<typeof vi.fn>;
		}
	).create = vi.fn();

	return mockClient;
};

const createMockContentInstance = (overrides = {}) => ({
	sid: "HX1234567890abcdef1234567890abcdef",
	friendlyName: "test_template",
	language: "en",
	types: {
		"twilio/text": { body: "Hello {{1}}" },
	},
	dateCreated: new Date("2024-01-01"),
	dateUpdated: new Date("2024-01-01"),
	...overrides,
});

const createMockV2ContentInstance = (overrides = {}) => ({
	...createMockContentInstance(),
	approvalRequests: {},
	...overrides,
});

const createMockApprovalInstance = (overrides: { status?: string } = {}) => ({
	whatsapp: {
		status: overrides.status ?? "approved",
		category: "UTILITY",
	},
});

describe("twilio-content-api-adapter", () => {
	let mockClient: TwilioClient;

	beforeEach(() => {
		vi.resetAllMocks();
		mockClient = createMockTwilioClient();
	});

	describe("listTemplates", () => {
		it("returns templates from v2 API", async () => {
			const mockContents = [
				createMockV2ContentInstance({
					sid: "HXaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa01",
				}),
				createMockV2ContentInstance({
					sid: "HXaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa02",
				}),
			];
			vi.mocked(
				mockClient.content.v2.contentAndApprovals.list,
			).mockResolvedValue(mockContents);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const templates = await adapter.listTemplates();

			expect(templates).toHaveLength(2);
			expect(mockClient.content.v2.contentAndApprovals.list).toHaveBeenCalled();
		});

		it("throws TwilioContentApiError on failure", async () => {
			const twilioError = new RestException({
				statusCode: 500,
				body: { message: "Internal error", code: 50_001 },
			} as Response);
			vi.mocked(
				mockClient.content.v2.contentAndApprovals.list,
			).mockRejectedValue(twilioError);

			const adapter = createContentTemplateAdapter({ client: mockClient });

			await expect(adapter.listTemplates()).rejects.toBeInstanceOf(
				TwilioContentApiError,
			);
		});

		it("throws TwilioContentApiError for non-RestException errors", async () => {
			vi.mocked(
				mockClient.content.v2.contentAndApprovals.list,
			).mockRejectedValue(new Error("Network error"));

			const adapter = createContentTemplateAdapter({ client: mockClient });

			await expect(adapter.listTemplates()).rejects.toBeInstanceOf(
				TwilioContentApiError,
			);
		});

		it("throws TwilioContentApiError for unknown error types", async () => {
			vi.mocked(
				mockClient.content.v2.contentAndApprovals.list,
			).mockRejectedValue("string error");

			const adapter = createContentTemplateAdapter({ client: mockClient });

			await expect(adapter.listTemplates()).rejects.toBeInstanceOf(
				TwilioContentApiError,
			);
		});

		it("captures Twilio error metadata when present", async () => {
			const twilioError = new RestException({
				statusCode: 500,
				body: { message: "Failure", code: 12_345 },
			} as Response);
			Object.defineProperty(twilioError, "code", { value: 12_345 });
			Object.defineProperty(twilioError, "moreInfo", {
				value: "https://example.com/twilio-info",
			});
			vi.mocked(
				mockClient.content.v2.contentAndApprovals.list,
			).mockRejectedValue(twilioError);

			const adapter = createContentTemplateAdapter({ client: mockClient });

			await expect(adapter.listTemplates()).rejects.toMatchObject({
				twilioCode: 12_345,
				twilioMoreInfo: "https://example.com/twilio-info",
			});
		});
	});

	describe("getTemplate", () => {
		it("returns template with approval status", async () => {
			const mockContent = createMockContentInstance();
			const mockApproval = createMockApprovalInstance();
			const contentFn = vi.mocked(mockClient.content.v1.contents);
			contentFn.mockReturnValue({
				fetch: vi.fn().mockResolvedValue(mockContent),
				remove: vi.fn(),
				approvalFetch: vi.fn().mockReturnValue({
					fetch: vi.fn().mockResolvedValue(mockApproval),
				}),
				approvalCreate: { create: vi.fn() },
			} as ReturnType<typeof contentFn>);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const template = await adapter.getTemplate(
				"HX1234567890abcdef1234567890abcdef" as ContentSid,
			);

			expect(template).not.toBeNull();
			expect(template?.friendlyName).toBe("test_template");
		});

		it("returns template when approval fetch fails (draft template)", async () => {
			const mockContent = createMockContentInstance();
			const contentFn = vi.mocked(mockClient.content.v1.contents);
			contentFn.mockReturnValue({
				fetch: vi.fn().mockResolvedValue(mockContent),
				remove: vi.fn(),
				approvalFetch: vi.fn().mockReturnValue({
					fetch: vi.fn().mockRejectedValue(new Error("Approval not found")),
				}),
				approvalCreate: { create: vi.fn() },
			} as ReturnType<typeof contentFn>);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const template = await adapter.getTemplate(
				"HX1234567890abcdef1234567890abcdef" as ContentSid,
			);

			expect(template).not.toBeNull();
		});

		it("returns null for 404 errors", async () => {
			const notFoundError = new RestException({
				statusCode: 404,
				body: { message: "Not found" },
			} as Response);
			Object.defineProperty(notFoundError, "status", { value: 404 });
			const contentFn = vi.mocked(mockClient.content.v1.contents);
			contentFn.mockReturnValue({
				fetch: vi.fn().mockRejectedValue(notFoundError),
				remove: vi.fn(),
				approvalFetch: vi.fn().mockReturnValue({ fetch: vi.fn() }),
				approvalCreate: { create: vi.fn() },
			} as ReturnType<typeof contentFn>);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const template = await adapter.getTemplate(
				"HX1234567890abcdef1234567890abcdef" as ContentSid,
			);

			expect(template).toBeNull();
		});

		it("throws TwilioContentApiError for other errors", async () => {
			const serverError = new RestException({
				statusCode: 500,
				body: { message: "Server error" },
			} as Response);
			Object.defineProperty(serverError, "status", { value: 500 });
			const contentFn = vi.mocked(mockClient.content.v1.contents);
			contentFn.mockReturnValue({
				fetch: vi.fn().mockRejectedValue(serverError),
				remove: vi.fn(),
				approvalFetch: vi.fn().mockReturnValue({ fetch: vi.fn() }),
				approvalCreate: { create: vi.fn() },
			} as ReturnType<typeof contentFn>);

			const adapter = createContentTemplateAdapter({ client: mockClient });

			await expect(
				adapter.getTemplate("HX1234567890abcdef1234567890abcdef" as ContentSid),
			).rejects.toBeInstanceOf(TwilioContentApiError);
		});
	});

	describe("createTemplate", () => {
		it("creates a text template successfully", async () => {
			const mockContent = createMockContentInstance();
			(
				mockClient.content.v1.contents as unknown as {
					create: ReturnType<typeof vi.fn>;
				}
			).create.mockResolvedValue(mockContent);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const input: CreateTemplateInput = {
				type: "text",
				friendlyName: "test_template",
				language: "en",
				body: "Hello {{1}}",
				category: "UTILITY",
			};
			const template = await adapter.createTemplate(input);

			expect(template.friendlyName).toBe("test_template");
		});

		it("creates a call-to-action template", async () => {
			const mockContent = createMockContentInstance({
				types: {
					"twilio/call-to-action": {
						body: "Visit us",
						actions: [
							{ type: "URL", title: "Visit", url: "https://example.com" },
						],
					},
				},
			});
			(
				mockClient.content.v1.contents as unknown as {
					create: ReturnType<typeof vi.fn>;
				}
			).create.mockResolvedValue(mockContent);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const input: CreateTemplateInput = {
				type: "call-to-action",
				friendlyName: "cta_template",
				language: "en",
				body: "Visit us",
				category: "MARKETING",
				buttons: [{ type: "URL", text: "Visit", url: "https://example.com" }],
			};
			const template = await adapter.createTemplate(input);

			expect(template).toBeDefined();
		});

		it("creates a quick-reply template", async () => {
			const mockContent = createMockContentInstance({
				types: {
					"twilio/quick-reply": {
						body: "Choose",
						actions: [{ type: "QUICK_REPLY", title: "Yes" }],
					},
				},
			});
			(
				mockClient.content.v1.contents as unknown as {
					create: ReturnType<typeof vi.fn>;
				}
			).create.mockResolvedValue(mockContent);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const input: CreateTemplateInput = {
				type: "quick-reply",
				friendlyName: "qr_template",
				language: "en",
				body: "Choose",
				category: "UTILITY",
				quickReplies: ["Yes", "No"],
			};
			const template = await adapter.createTemplate(input);

			expect(template).toBeDefined();
		});

		it("creates a list-picker template", async () => {
			const mockContent = createMockContentInstance({
				types: {
					"twilio/list-picker": {
						body: "Select",
						button: "Choose",
						items: [{ item: "Option 1", id: "opt1" }],
					},
				},
			});
			(
				mockClient.content.v1.contents as unknown as {
					create: ReturnType<typeof vi.fn>;
				}
			).create.mockResolvedValue(mockContent);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const input: CreateTemplateInput = {
				type: "list-picker",
				friendlyName: "list_template",
				language: "en",
				body: "Select",
				button: "Choose",
				items: [{ item: "Option 1", id: "opt1" }],
				category: "UTILITY",
			};
			const template = await adapter.createTemplate(input);

			expect(template).toBeDefined();
		});

		it("creates a card template", async () => {
			const mockContent = createMockContentInstance({
				types: {
					"twilio/card": {
						title: "Card Title",
						body: "Card body",
					},
				},
			});
			(
				mockClient.content.v1.contents as unknown as {
					create: ReturnType<typeof vi.fn>;
				}
			).create.mockResolvedValue(mockContent);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const input: CreateTemplateInput = {
				type: "card",
				friendlyName: "card_template",
				language: "en",
				body: "Card body",
				title: "Card Title",
				category: "UTILITY",
			};
			const template = await adapter.createTemplate(input);

			expect(template).toBeDefined();
		});

		it("creates a flow template", async () => {
			const mockContent = createMockContentInstance({
				types: {
					"whatsapp/flows": {
						body: "Start flow",
						actions: [
							{
								type: "FLOW",
								flow_id: "flow_1",
								flow_token: "tok_1",
								title: "Open",
							},
						],
					},
				},
			});
			(
				mockClient.content.v1.contents as unknown as {
					create: ReturnType<typeof vi.fn>;
				}
			).create.mockResolvedValue(mockContent);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const input: CreateTemplateInput = {
				type: "flow",
				friendlyName: "flow_template",
				language: "en",
				body: "Start flow",
				category: "UTILITY",
				flow: {
					flowId: "flow_1",
					flowToken: "tok_1",
					buttonText: "Open",
				},
			};
			const template = await adapter.createTemplate(input);

			expect(template).toBeDefined();
			expect(template.contentType).toBe("whatsapp/flows");
		});

		it("creates a catalog template", async () => {
			const mockContent = createMockContentInstance({
				types: {
					"twilio/catalog": {
						body: "Browse",
						catalog_id: "cat_1",
						title: "Products",
					},
				},
			});
			(
				mockClient.content.v1.contents as unknown as {
					create: ReturnType<typeof vi.fn>;
				}
			).create.mockResolvedValue(mockContent);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const input: CreateTemplateInput = {
				type: "catalog",
				friendlyName: "catalog_template",
				language: "en",
				body: "Browse",
				category: "MARKETING",
				catalogId: "cat_1",
				catalogTitle: "Products",
			};
			const template = await adapter.createTemplate(input);

			expect(template).toBeDefined();
		});

		it("creates a carousel template", async () => {
			const mockContent = createMockContentInstance({
				types: {
					"twilio/carousel": {
						body: "Carousel",
						cards: [{ title: "Card 1", body: "First card" }],
					},
				},
			});
			(
				mockClient.content.v1.contents as unknown as {
					create: ReturnType<typeof vi.fn>;
				}
			).create.mockResolvedValue(mockContent);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const input: CreateTemplateInput = {
				type: "carousel",
				friendlyName: "carousel_template",
				language: "en",
				body: "Carousel",
				cards: [{ title: "Card 1", body: "First card" }],
				category: "MARKETING",
			};
			const template = await adapter.createTemplate(input);

			expect(template).toBeDefined();
		});

		it("throws ValidationError for empty list-picker items", async () => {
			const adapter = createContentTemplateAdapter({ client: mockClient });
			const input: CreateTemplateInput = {
				type: "list-picker",
				friendlyName: "empty_list_template",
				language: "en",
				body: "Select",
				button: "Choose",
				items: [],
				category: "UTILITY",
			};

			await expect(adapter.createTemplate(input)).rejects.toBeInstanceOf(
				ValidationError,
			);
		});

		it("throws ValidationError for empty carousel cards", async () => {
			const adapter = createContentTemplateAdapter({ client: mockClient });
			const input: CreateTemplateInput = {
				type: "carousel",
				friendlyName: "empty_carousel_template",
				language: "en",
				body: "Carousel",
				cards: [],
				category: "MARKETING",
			};

			await expect(adapter.createTemplate(input)).rejects.toBeInstanceOf(
				ValidationError,
			);
		});

		it("throws TwilioContentApiError on API failure", async () => {
			const twilioError = new RestException({
				statusCode: 400,
				body: { message: "Invalid template" },
			} as Response);
			(
				mockClient.content.v1.contents as unknown as {
					create: ReturnType<typeof vi.fn>;
				}
			).create.mockRejectedValue(twilioError);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const input: CreateTemplateInput = {
				type: "text",
				friendlyName: "failing_template",
				language: "en",
				body: "Test",
				category: "UTILITY",
			};

			await expect(adapter.createTemplate(input)).rejects.toBeInstanceOf(
				TwilioContentApiError,
			);
		});

		it("includes variables in payload when provided", async () => {
			const mockContent = createMockContentInstance();
			const createFn = (
				mockClient.content.v1.contents as unknown as {
					create: ReturnType<typeof vi.fn>;
				}
			).create;
			createFn.mockResolvedValue(mockContent);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const input: CreateTemplateInput = {
				type: "text",
				friendlyName: "var_template",
				language: "en",
				body: "Hello {{1}}, order {{2}}",
				category: "UTILITY",
				variables: [
					{ index: 1, exampleValue: "John" },
					{ index: 2, exampleValue: "12345" },
				],
			};
			await adapter.createTemplate(input);

			expect(createFn).toHaveBeenCalledWith(
				expect.objectContaining({
					variables: { "1": "John", "2": "12345" },
				}),
			);
		});

		it("omits variables payload when no variables exist", async () => {
			const mockContent = createMockContentInstance();
			const createFn = (
				mockClient.content.v1.contents as unknown as {
					create: ReturnType<typeof vi.fn>;
				}
			).create;
			createFn.mockResolvedValue(mockContent);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			await adapter.createTemplate({
				type: "text",
				friendlyName: "no_vars_template",
				language: "en",
				body: "Hello there",
				category: "UTILITY",
			});

			const [payload] = createFn.mock.calls[0] ?? [];
			expect(payload).toBeDefined();
			expect("variables" in payload).toBe(false);
		});

		it("uses placeholder variables when examples are missing", async () => {
			const mockContent = createMockContentInstance();
			const createFn = (
				mockClient.content.v1.contents as unknown as {
					create: ReturnType<typeof vi.fn>;
				}
			).create;
			createFn.mockResolvedValue(mockContent);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			await adapter.createTemplate({
				type: "text",
				friendlyName: "placeholder_vars_template",
				language: "en",
				body: "Hello {{1}}",
				category: "UTILITY",
				variables: [{ index: 1 }],
			});

			expect(createFn).toHaveBeenCalledWith(
				expect.objectContaining({
					variables: { "1": "{{1}}" },
				}),
			);
		});

		it("rethrows ConfigurationError from create", async () => {
			const configError = new ConfigurationError("Missing config");
			(
				mockClient.content.v1.contents as unknown as {
					create: ReturnType<typeof vi.fn>;
				}
			).create.mockRejectedValue(configError);

			const adapter = createContentTemplateAdapter({ client: mockClient });

			await expect(
				adapter.createTemplate({
					type: "text",
					friendlyName: "config_template",
					language: "en",
					body: "Hello",
					category: "UTILITY",
				}),
			).rejects.toBe(configError);
		});
	});

	describe("submitForApproval", () => {
		it("submits template for approval successfully", async () => {
			const mockContent = createMockContentInstance();
			const mockApproval = createMockApprovalInstance({ status: "pending" });
			const contentFn = vi.mocked(mockClient.content.v1.contents);
			contentFn.mockReturnValue({
				fetch: vi.fn().mockResolvedValue(mockContent),
				remove: vi.fn(),
				approvalFetch: vi.fn().mockReturnValue({
					fetch: vi.fn().mockResolvedValue(mockApproval),
				}),
				approvalCreate: {
					create: vi.fn().mockResolvedValue({}),
				},
			} as ReturnType<typeof contentFn>);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const template = await adapter.submitForApproval(
				"HX1234567890abcdef1234567890abcdef" as ContentSid,
				"UTILITY" as TemplateCategory,
			);

			expect(template.approvalStatus).toBe("pending");
		});

		it("throws TwilioContentApiError on approval failure", async () => {
			const twilioError = new RestException({
				statusCode: 400,
				body: { message: "Already submitted" },
			} as Response);
			const contentFn = vi.mocked(mockClient.content.v1.contents);
			contentFn.mockReturnValue({
				fetch: vi.fn(),
				remove: vi.fn(),
				approvalFetch: vi.fn().mockReturnValue({ fetch: vi.fn() }),
				approvalCreate: {
					create: vi.fn().mockRejectedValue(twilioError),
				},
			} as ReturnType<typeof contentFn>);

			const adapter = createContentTemplateAdapter({ client: mockClient });

			await expect(
				adapter.submitForApproval(
					"HX1234567890abcdef1234567890abcdef" as ContentSid,
					"UTILITY" as TemplateCategory,
				),
			).rejects.toBeInstanceOf(TwilioContentApiError);
		});
	});

	describe("deleteTemplate", () => {
		it("deletes template successfully", async () => {
			const contentFn = vi.mocked(mockClient.content.v1.contents);
			contentFn.mockReturnValue({
				fetch: vi.fn(),
				remove: vi.fn().mockResolvedValue(undefined),
				approvalFetch: vi.fn().mockReturnValue({ fetch: vi.fn() }),
				approvalCreate: { create: vi.fn() },
			} as ReturnType<typeof contentFn>);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			await adapter.deleteTemplate(
				"HX1234567890abcdef1234567890abcdef" as ContentSid,
			);

			expect(contentFn).toHaveBeenCalledWith(
				"HX1234567890abcdef1234567890abcdef",
			);
		});

		it("succeeds silently for 404 (idempotent)", async () => {
			const notFoundError = new RestException({
				statusCode: 404,
				body: { message: "Not found" },
			} as Response);
			Object.defineProperty(notFoundError, "status", { value: 404 });
			const contentFn = vi.mocked(mockClient.content.v1.contents);
			contentFn.mockReturnValue({
				fetch: vi.fn(),
				remove: vi.fn().mockRejectedValue(notFoundError),
				approvalFetch: vi.fn().mockReturnValue({ fetch: vi.fn() }),
				approvalCreate: { create: vi.fn() },
			} as ReturnType<typeof contentFn>);

			const adapter = createContentTemplateAdapter({ client: mockClient });

			await expect(
				adapter.deleteTemplate(
					"HX1234567890abcdef1234567890abcdef" as ContentSid,
				),
			).resolves.toBeUndefined();
		});

		it("throws TwilioContentApiError for other errors", async () => {
			const serverError = new RestException({
				statusCode: 500,
				body: { message: "Server error" },
			} as Response);
			Object.defineProperty(serverError, "status", { value: 500 });
			const contentFn = vi.mocked(mockClient.content.v1.contents);
			contentFn.mockReturnValue({
				fetch: vi.fn(),
				remove: vi.fn().mockRejectedValue(serverError),
				approvalFetch: vi.fn().mockReturnValue({ fetch: vi.fn() }),
				approvalCreate: { create: vi.fn() },
			} as ReturnType<typeof contentFn>);

			const adapter = createContentTemplateAdapter({ client: mockClient });

			await expect(
				adapter.deleteTemplate(
					"HX1234567890abcdef1234567890abcdef" as ContentSid,
				),
			).rejects.toBeInstanceOf(TwilioContentApiError);
		});
	});

	describe("sendTemplateMessage", () => {
		it("sends message with from number", async () => {
			vi.mocked(mockClient.messages.create).mockResolvedValue({
				sid: "SM1234567890abcdef1234567890abcdef",
			} as Awaited<ReturnType<typeof mockClient.messages.create>>);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const result = await adapter.sendTemplateMessage({
				to: "whatsapp:+14155551234" as WhatsAppNumber,
				contentSid: "HX1234567890abcdef1234567890abcdef" as ContentSid,
				from: "+14155559999" as Parameters<
					typeof adapter.sendTemplateMessage
				>[0]["from"],
			});

			expect(result.messageSid).toBeDefined();
			expect(mockClient.messages.create).toHaveBeenCalledWith(
				expect.objectContaining({
					from: "whatsapp:+14155559999",
				}),
			);
		});

		it("sends message with messaging service SID", async () => {
			vi.mocked(mockClient.messages.create).mockResolvedValue({
				sid: "SM1234567890abcdef1234567890abcdef",
			} as Awaited<ReturnType<typeof mockClient.messages.create>>);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			const result = await adapter.sendTemplateMessage({
				to: "whatsapp:+14155551234" as WhatsAppNumber,
				contentSid: "HX1234567890abcdef1234567890abcdef" as ContentSid,
				messagingServiceSid: "MG1234567890",
			});

			expect(result.messageSid).toBeDefined();
			expect(mockClient.messages.create).toHaveBeenCalledWith(
				expect.objectContaining({
					messagingServiceSid: "MG1234567890",
				}),
			);
		});

		it("sends message with content variables", async () => {
			vi.mocked(mockClient.messages.create).mockResolvedValue({
				sid: "SM1234567890abcdef1234567890abcdef",
			} as Awaited<ReturnType<typeof mockClient.messages.create>>);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			await adapter.sendTemplateMessage({
				to: "whatsapp:+14155551234" as WhatsAppNumber,
				contentSid: "HX1234567890abcdef1234567890abcdef" as ContentSid,
				messagingServiceSid: "MG1234567890",
				contentVariables: { 1: "John", 2: "12345" },
			});

			expect(mockClient.messages.create).toHaveBeenCalledWith(
				expect.objectContaining({
					contentVariables: JSON.stringify({ "1": "John", "2": "12345" }),
				}),
			);
		});

		it("omits contentVariables when empty object is provided", async () => {
			vi.mocked(mockClient.messages.create).mockResolvedValue({
				sid: "SM1234567890abcdef1234567890abcdef",
			} as Awaited<ReturnType<typeof mockClient.messages.create>>);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			await adapter.sendTemplateMessage({
				to: "whatsapp:+14155551234" as WhatsAppNumber,
				contentSid: "HX1234567890abcdef1234567890abcdef" as ContentSid,
				messagingServiceSid: "MG1234567890",
				contentVariables: {},
			});

			const [payload] =
				vi.mocked(mockClient.messages.create).mock.calls[0] ?? [];
			expect(payload).toBeDefined();
			expect("contentVariables" in payload).toBe(false);
		});

		it("throws ConfigurationError without from or messagingServiceSid", async () => {
			const adapter = createContentTemplateAdapter({ client: mockClient });

			await expect(
				adapter.sendTemplateMessage({
					to: "whatsapp:+14155551234" as WhatsAppNumber,
					contentSid: "HX1234567890abcdef1234567890abcdef" as ContentSid,
				}),
			).rejects.toBeInstanceOf(ConfigurationError);
		});

		it("prefixes whatsapp: to from number if not present", async () => {
			vi.mocked(mockClient.messages.create).mockResolvedValue({
				sid: "SM1234567890abcdef1234567890abcdef",
			} as Awaited<ReturnType<typeof mockClient.messages.create>>);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			await adapter.sendTemplateMessage({
				to: "whatsapp:+14155551234" as WhatsAppNumber,
				contentSid: "HX1234567890abcdef1234567890abcdef" as ContentSid,
				from: "+14155559999" as Parameters<
					typeof adapter.sendTemplateMessage
				>[0]["from"],
			});

			expect(mockClient.messages.create).toHaveBeenCalledWith(
				expect.objectContaining({
					from: "whatsapp:+14155559999",
				}),
			);
		});

		it("does not double-prefix whatsapp: if already present", async () => {
			vi.mocked(mockClient.messages.create).mockResolvedValue({
				sid: "SM1234567890abcdef1234567890abcdef",
			} as Awaited<ReturnType<typeof mockClient.messages.create>>);

			const adapter = createContentTemplateAdapter({ client: mockClient });
			await adapter.sendTemplateMessage({
				to: "whatsapp:+14155551234" as WhatsAppNumber,
				contentSid: "HX1234567890abcdef1234567890abcdef" as ContentSid,
				from: "whatsapp:+14155559999" as Parameters<
					typeof adapter.sendTemplateMessage
				>[0]["from"],
			});

			expect(mockClient.messages.create).toHaveBeenCalledWith(
				expect.objectContaining({
					from: "whatsapp:+14155559999",
				}),
			);
		});

		it("throws TwilioContentApiError on send failure", async () => {
			const twilioError = new RestException({
				statusCode: 400,
				body: { message: "Invalid number" },
			} as Response);
			vi.mocked(mockClient.messages.create).mockRejectedValue(twilioError);

			const adapter = createContentTemplateAdapter({ client: mockClient });

			await expect(
				adapter.sendTemplateMessage({
					to: "whatsapp:+14155551234" as WhatsAppNumber,
					contentSid: "HX1234567890abcdef1234567890abcdef" as ContentSid,
					messagingServiceSid: "MG1234567890",
				}),
			).rejects.toBeInstanceOf(TwilioContentApiError);
		});

		it("re-throws domain errors without adapting", async () => {
			const configError = new ConfigurationError("Test config error");
			vi.mocked(mockClient.messages.create).mockImplementation(() => {
				throw configError;
			});

			const adapter = createContentTemplateAdapter({ client: mockClient });

			await expect(
				adapter.sendTemplateMessage({
					to: "whatsapp:+14155551234" as WhatsAppNumber,
					contentSid: "HX1234567890abcdef1234567890abcdef" as ContentSid,
					messagingServiceSid: "MG1234567890",
				}),
			).rejects.toBe(configError);
		});
	});
});
