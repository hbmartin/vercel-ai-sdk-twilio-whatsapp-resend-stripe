import { describe, expect, it } from "vitest";
import {
	convertNamedToNumericBody,
	extractNamedVariables,
	extractVariables,
	parseContentSid,
	substituteVariables,
	type Template,
	TemplateSchema,
	toTemplateSummary,
} from "@/modules/whatsapp/domain/template";

describe("extractVariables", () => {
	it("returns empty array for text without variables", () => {
		const result = extractVariables("Hello, world!");
		expect(result).toEqual([]);
	});

	it("extracts single variable", () => {
		const result = extractVariables("Hello, {{1}}!");
		expect(result).toEqual([{ index: 1 }]);
	});

	it("extracts multiple variables in order", () => {
		const result = extractVariables("Hello {{1}}, your order {{2}} is ready.");
		expect(result).toEqual([{ index: 1 }, { index: 2 }]);
	});

	it("deduplicates repeated variables", () => {
		const result = extractVariables("Hello {{1}}, {{1}} is your name.");
		expect(result).toEqual([{ index: 1 }]);
	});

	it("sorts variables by index", () => {
		const result = extractVariables("{{3}} comes after {{1}} and {{2}}");
		expect(result).toEqual([{ index: 1 }, { index: 2 }, { index: 3 }]);
	});

	it("handles variables with gaps", () => {
		const result = extractVariables("{{1}} and {{5}} with gap");
		expect(result).toEqual([{ index: 1 }, { index: 5 }]);
	});

	it("handles multiline text", () => {
		const result = extractVariables("Line 1: {{1}}\nLine 2: {{2}}");
		expect(result).toEqual([{ index: 1 }, { index: 2 }]);
	});

	it("returns empty for double braces without number", () => {
		const result = extractVariables("Hello {{name}}!");
		expect(result).toEqual([]);
	});

	it("returns empty for incomplete variable syntax", () => {
		const result = extractVariables("Hello {1}!");
		expect(result).toEqual([]);
	});
});

describe("substituteVariables", () => {
	it("returns original text when no variables", () => {
		const result = substituteVariables("Hello, world!", {});
		expect(result).toBe("Hello, world!");
	});

	it("substitutes single variable", () => {
		const result = substituteVariables("Hello, {{1}}!", { 1: "John" });
		expect(result).toBe("Hello, John!");
	});

	it("substitutes multiple variables", () => {
		const result = substituteVariables(
			"Hello {{1}}, your order {{2}} is ready.",
			{
				1: "John",
				2: "#12345",
			},
		);
		expect(result).toBe("Hello John, your order #12345 is ready.");
	});

	it("substitutes repeated variables", () => {
		const result = substituteVariables("Hello {{1}}, {{1}} is your name.", {
			1: "John",
		});
		expect(result).toBe("Hello John, John is your name.");
	});

	it("leaves unmatched variables as-is", () => {
		const result = substituteVariables("Hello {{1}} and {{2}}!", { 1: "John" });
		expect(result).toBe("Hello John and {{2}}!");
	});

	it("handles empty string substitution", () => {
		const result = substituteVariables("Hello {{1}}!", { 1: "" });
		expect(result).toBe("Hello !");
	});

	it("ignores extra values not in template", () => {
		const result = substituteVariables("Hello {{1}}!", {
			1: "John",
			2: "Extra",
			3: "Ignored",
		});
		expect(result).toBe("Hello John!");
	});
});

describe("toTemplateSummary", () => {
	it("converts full template to summary", () => {
		const template: Template = {
			sid: parseContentSid("HX1234567890abcdef1234567890abcdef"),
			friendlyName: "test_template",
			language: "en",
			body: "Hello {{1}}!",
			contentType: "twilio/text",
			variables: [{ index: 1 }],
			approvalStatus: "approved",
			category: "UTILITY",
			dateCreated: new Date("2024-01-01"),
			dateUpdated: new Date("2024-01-02"),
		};

		const summary = toTemplateSummary(template);

		expect(summary).toEqual({
			sid: template.sid,
			friendlyName: "test_template",
			language: "en",
			contentType: "twilio/text",
			approvalStatus: "approved",
			category: "UTILITY",
			variableCount: 1,
			dateCreated: new Date("2024-01-01"),
			dateUpdated: new Date("2024-01-02"),
		});
	});

	it("handles template with no variables", () => {
		const template: Template = {
			sid: parseContentSid("HX1234567890abcdef1234567890abcdef"),
			friendlyName: "simple_template",
			language: "es",
			body: "Hello world!",
			contentType: "twilio/text",
			variables: [],
			approvalStatus: "draft",
			dateCreated: new Date("2024-01-01"),
			dateUpdated: new Date("2024-01-01"),
		};

		const summary = toTemplateSummary(template);

		expect(summary.variableCount).toBe(0);
		expect(summary.category).toBeUndefined();
	});

	it("handles template with multiple variables", () => {
		const template: Template = {
			sid: parseContentSid("HX1234567890abcdef1234567890abcdef"),
			friendlyName: "multi_var_template",
			language: "en",
			body: "Hello {{1}}, your order {{2}} ships on {{3}}.",
			contentType: "twilio/text",
			variables: [{ index: 1 }, { index: 2 }, { index: 3 }],
			approvalStatus: "pending",
			category: "MARKETING",
			dateCreated: new Date("2024-01-01"),
			dateUpdated: new Date("2024-01-03"),
		};

		const summary = toTemplateSummary(template);

		expect(summary.variableCount).toBe(3);
	});
});

describe("TemplateSchema list-picker validation", () => {
	const baseTemplate = {
		sid: "HX1234567890abcdef1234567890abcdef",
		friendlyName: "list_picker_template",
		language: "en",
		body: "Select an option:",
		variables: [],
		approvalStatus: "draft",
		dateCreated: new Date("2024-01-01"),
		dateUpdated: new Date("2024-01-01"),
	};

	it("validates list-picker with all required fields", () => {
		const template = {
			...baseTemplate,
			contentType: "twilio/list-picker",
			listItems: [{ item: "Option 1", id: "opt1" }],
			listPickerButton: "Select",
		};

		const result = TemplateSchema.safeParse(template);

		expect(result.success).toBe(true);
	});

	it("rejects list-picker without listItems", () => {
		const template = {
			...baseTemplate,
			contentType: "twilio/list-picker",
			listPickerButton: "Select",
		};

		const result = TemplateSchema.safeParse(template);

		expect(result.success).toBe(false);
		if (!result.success) {
			const listItemsError = result.error.issues.find(
				(issue) => issue.path[0] === "listItems",
			);
			expect(listItemsError?.message).toContain(
				"At least one item is required",
			);
		}
	});

	it("rejects list-picker with empty listItems", () => {
		const template = {
			...baseTemplate,
			contentType: "twilio/list-picker",
			listItems: [],
			listPickerButton: "Select",
		};

		const result = TemplateSchema.safeParse(template);

		expect(result.success).toBe(false);
		if (!result.success) {
			const listItemsError = result.error.issues.find(
				(issue) => issue.path[0] === "listItems",
			);
			expect(listItemsError?.message).toContain(
				"At least one item is required",
			);
		}
	});

	it("rejects list-picker without listPickerButton", () => {
		const template = {
			...baseTemplate,
			contentType: "twilio/list-picker",
			listItems: [{ item: "Option 1", id: "opt1" }],
		};

		const result = TemplateSchema.safeParse(template);

		expect(result.success).toBe(false);
		if (!result.success) {
			const buttonError = result.error.issues.find(
				(issue) => issue.path[0] === "listPickerButton",
			);
			expect(buttonError?.message).toContain(
				"Button text is required for list-picker templates",
			);
		}
	});

	it("rejects list-picker with whitespace-only listPickerButton", () => {
		const template = {
			...baseTemplate,
			contentType: "twilio/list-picker",
			listItems: [{ item: "Option 1", id: "opt1" }],
			listPickerButton: "   ",
		};

		const result = TemplateSchema.safeParse(template);

		expect(result.success).toBe(false);
		if (!result.success) {
			const buttonError = result.error.issues.find(
				(issue) => issue.path[0] === "listPickerButton",
			);
			expect(buttonError?.message).toContain(
				"Button text is required for list-picker templates",
			);
		}
	});

	it("rejects list-picker with more than 10 items", () => {
		const template = {
			...baseTemplate,
			contentType: "twilio/list-picker",
			listItems: Array.from({ length: 11 }, (_, i) => ({
				item: `Option ${i + 1}`,
				id: `opt${i + 1}`,
			})),
			listPickerButton: "Select",
		};

		const result = TemplateSchema.safeParse(template);

		expect(result.success).toBe(false);
		if (!result.success) {
			const listItemsError = result.error.issues.find(
				(issue) => issue.path[0] === "listItems",
			);
			expect(listItemsError?.message).toContain("Maximum 10 items allowed");
		}
	});

	it("allows list-picker with exactly 10 items", () => {
		const template = {
			...baseTemplate,
			contentType: "twilio/list-picker",
			listItems: Array.from({ length: 10 }, (_, i) => ({
				item: `Option ${i + 1}`,
				id: `opt${i + 1}`,
			})),
			listPickerButton: "Select",
		};

		const result = TemplateSchema.safeParse(template);

		expect(result.success).toBe(true);
	});

	it("reports both errors when listItems and listPickerButton are missing", () => {
		const template = {
			...baseTemplate,
			contentType: "twilio/list-picker",
		};

		const result = TemplateSchema.safeParse(template);

		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.error.issues).toHaveLength(2);
			const paths = result.error.issues.map((issue) => issue.path[0]);
			expect(paths).toContain("listItems");
			expect(paths).toContain("listPickerButton");
		}
	});

	it("allows non-list-picker types without listItems or listPickerButton", () => {
		const textTemplate = {
			...baseTemplate,
			contentType: "twilio/text",
		};

		const result = TemplateSchema.safeParse(textTemplate);

		expect(result.success).toBe(true);
	});

	it("allows call-to-action type without list-picker fields", () => {
		const ctaTemplate = {
			...baseTemplate,
			contentType: "twilio/call-to-action",
			buttons: [{ type: "URL", text: "Visit", url: "https://example.com" }],
		};

		const result = TemplateSchema.safeParse(ctaTemplate);

		expect(result.success).toBe(true);
	});
});

describe("TemplateSchema whatsapp/flows validation", () => {
	const baseTemplate = {
		sid: "HX1234567890abcdef1234567890abcdef",
		friendlyName: "flow_template",
		language: "en",
		body: "Complete the flow:",
		variables: [],
		approvalStatus: "draft",
		dateCreated: new Date("2024-01-01"),
		dateUpdated: new Date("2024-01-01"),
	};

	it("validates whatsapp/flows with flow field present", () => {
		const template = {
			...baseTemplate,
			contentType: "whatsapp/flows",
			flow: {
				flowId: "flow_123",
				flowToken: "token_abc",
				buttonText: "Start",
			},
		};

		const result = TemplateSchema.safeParse(template);
		expect(result.success).toBe(true);
	});

	it("rejects whatsapp/flows without flow field", () => {
		const template = {
			...baseTemplate,
			contentType: "whatsapp/flows",
		};

		const result = TemplateSchema.safeParse(template);
		expect(result.success).toBe(false);
		if (!result.success) {
			const flowError = result.error.issues.find(
				(issue) => issue.path[0] === "flow",
			);
			expect(flowError?.message).toContain(
				"Flow configuration is required for whatsapp/flows templates",
			);
		}
	});

	it("allows non-flow types without flow field", () => {
		const template = {
			...baseTemplate,
			contentType: "twilio/text",
		};

		const result = TemplateSchema.safeParse(template);
		expect(result.success).toBe(true);
	});
});

describe("TemplateSchema twilio/catalog validation", () => {
	const baseTemplate = {
		sid: "HX1234567890abcdef1234567890abcdef",
		friendlyName: "catalog_template",
		language: "en",
		body: "Browse our catalog:",
		variables: [],
		approvalStatus: "draft",
		dateCreated: new Date("2024-01-01"),
		dateUpdated: new Date("2024-01-01"),
	};

	it("validates twilio/catalog with catalogId present", () => {
		const template = {
			...baseTemplate,
			contentType: "twilio/catalog",
			catalogId: "catalog_123",
		};

		const result = TemplateSchema.safeParse(template);
		expect(result.success).toBe(true);
	});

	it("validates twilio/catalog with all catalog fields", () => {
		const template = {
			...baseTemplate,
			contentType: "twilio/catalog",
			catalogId: "catalog_123",
			catalogTitle: "Our Products",
			catalogSubtitle: "Best sellers",
			catalogStaticItems: [{ id: "item_1", sectionTitle: "Featured" }],
			catalogDynamicItemsPlaceholder: "{{items}}",
		};

		const result = TemplateSchema.safeParse(template);
		expect(result.success).toBe(true);
	});

	it("rejects twilio/catalog without catalogId", () => {
		const template = {
			...baseTemplate,
			contentType: "twilio/catalog",
		};

		const result = TemplateSchema.safeParse(template);
		expect(result.success).toBe(false);
		if (!result.success) {
			const catalogError = result.error.issues.find(
				(issue) => issue.path[0] === "catalogId",
			);
			expect(catalogError?.message).toContain(
				"Catalog ID is required for twilio/catalog templates",
			);
		}
	});

	it("allows non-catalog types without catalogId", () => {
		const template = {
			...baseTemplate,
			contentType: "twilio/text",
		};

		const result = TemplateSchema.safeParse(template);
		expect(result.success).toBe(true);
	});
});

describe("extractNamedVariables", () => {
	it("returns empty array for text without variables", () => {
		const result = extractNamedVariables("Hello, world!");
		expect(result).toEqual([]);
	});

	it("extracts single named variable", () => {
		const result = extractNamedVariables("Hello, {{customer_name}}!");
		expect(result).toEqual([{ name: "customer_name", index: 1 }]);
	});

	it("extracts multiple named variables in order", () => {
		const result = extractNamedVariables(
			"Hello {{customer_name}}, your order {{order_number}} is ready.",
		);
		expect(result).toEqual([
			{ name: "customer_name", index: 1 },
			{ name: "order_number", index: 2 },
		]);
	});

	it("deduplicates repeated variables", () => {
		const result = extractNamedVariables(
			"Hello {{name}}, {{name}} is your name.",
		);
		expect(result).toEqual([{ name: "name", index: 1 }]);
	});

	it("assigns same index to duplicate variable names", () => {
		const result = extractNamedVariables(
			"Dear {{customer}}, thank you {{customer}} for shopping with us.",
		);
		expect(result).toEqual([{ name: "customer", index: 1 }]);
	});

	it("handles variables with underscores", () => {
		const result = extractNamedVariables("Hello {{first_name}} {{last_name}}!");
		expect(result).toEqual([
			{ name: "first_name", index: 1 },
			{ name: "last_name", index: 2 },
		]);
	});

	it("handles variables with numbers (not at start)", () => {
		const result = extractNamedVariables("Order {{order_v2}}!");
		expect(result).toEqual([{ name: "order_v2", index: 1 }]);
	});

	it("does not extract numeric-only variables", () => {
		const result = extractNamedVariables("Hello {{1}}!");
		expect(result).toEqual([]);
	});

	it("handles variables starting with underscore", () => {
		const result = extractNamedVariables("Hello {{_private}}!");
		expect(result).toEqual([{ name: "_private", index: 1 }]);
	});

	it("handles multiline text", () => {
		const result = extractNamedVariables(
			"Line 1: {{first_var}}\nLine 2: {{second_var}}",
		);
		expect(result).toEqual([
			{ name: "first_var", index: 1 },
			{ name: "second_var", index: 2 },
		]);
	});
});

describe("convertNamedToNumericBody", () => {
	it("returns original text when no variables", () => {
		const result = convertNamedToNumericBody("Hello, world!", []);
		expect(result).toBe("Hello, world!");
	});

	it("converts single named variable", () => {
		const variables = [{ name: "customer_name", index: 1 }];
		const result = convertNamedToNumericBody(
			"Hello, {{customer_name}}!",
			variables,
		);
		expect(result).toBe("Hello, {{1}}!");
	});

	it("converts multiple named variables", () => {
		const variables = [
			{ name: "customer_name", index: 1 },
			{ name: "order_number", index: 2 },
		];
		const result = convertNamedToNumericBody(
			"Hello {{customer_name}}, your order {{order_number}} is ready.",
			variables,
		);
		expect(result).toBe("Hello {{1}}, your order {{2}} is ready.");
	});

	it("converts repeated variables to same index", () => {
		const variables = [{ name: "name", index: 1 }];
		const result = convertNamedToNumericBody(
			"Hello {{name}}, {{name}} is your name.",
			variables,
		);
		expect(result).toBe("Hello {{1}}, {{1}} is your name.");
	});

	it("preserves variables not in mapping", () => {
		const variables = [{ name: "known", index: 1 }];
		const result = convertNamedToNumericBody(
			"Hello {{known}} and {{unknown}}!",
			variables,
		);
		expect(result).toBe("Hello {{1}} and {{unknown}}!");
	});

	it("handles empty string", () => {
		const result = convertNamedToNumericBody("", []);
		expect(result).toBe("");
	});

	it("preserves numeric variables", () => {
		const variables = [{ name: "name", index: 1 }];
		const result = convertNamedToNumericBody(
			"Hello {{name}} and {{2}}!",
			variables,
		);
		// {{2}} is numeric so it doesn't match the named variable regex
		expect(result).toBe("Hello {{1}} and {{2}}!");
	});
});
