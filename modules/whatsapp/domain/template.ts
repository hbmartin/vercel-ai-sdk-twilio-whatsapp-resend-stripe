/**
 * WhatsApp Template Domain Types
 *
 * Core types for managing WhatsApp message templates via Twilio Content API.
 * Templates enable outbound messaging outside the 24-hour customer service window.
 */

import { z } from "zod";

// ============================================================================
// Content SID (Branded Type)
// ============================================================================

const CONTENT_SID_REGEX = /^HX[a-f0-9]{32}$/i;

/**
 * Zod schema for Twilio Content SID validation.
 */
export const ContentSidSchema = z
	.string()
	.regex(
		CONTENT_SID_REGEX,
		'Content SID must start with "HX" followed by 32 hex characters',
	);

/**
 * Branded type for Twilio Content SID.
 * Guarantees the value has been validated (starts with "HX").
 * Use `parseContentSid()` to create instances.
 */
declare const ContentSidBrand: unique symbol;
export type ContentSid = string & {
	readonly [ContentSidBrand]: typeof ContentSidBrand;
};

export function isContentSid(value: string): value is ContentSid {
	return ContentSidSchema.safeParse(value).success;
}

export function parseContentSid(value: string): ContentSid {
	const trimmed = value.trim();
	const result = ContentSidSchema.safeParse(trimmed);
	if (!result.success) {
		throw new TypeError(
			`Invalid Content SID: "${value}" must start with "HX" followed by 32 hex characters.`,
		);
	}
	return trimmed as ContentSid;
}

// ============================================================================
// Enum Schemas
// ============================================================================

/**
 * Template categories as defined by WhatsApp Business API.
 * UTILITY: transactional messages (order updates, account alerts)
 * MARKETING: promotional content
 */
export const TEMPLATE_CATEGORIES = ["UTILITY", "MARKETING"] as const;
export const TemplateCategorySchema = z.enum(TEMPLATE_CATEGORIES);
export type TemplateCategory = z.infer<typeof TemplateCategorySchema>;

/** Validates if a value is a valid TemplateCategory using Zod schema */
export function isTemplateCategory(value: unknown): value is TemplateCategory {
	return TemplateCategorySchema.safeParse(value).success;
}

/**
 * Template approval lifecycle states.
 * - draft: Not yet submitted to WhatsApp
 * - pending: Submitted, awaiting WhatsApp review
 * - approved: Ready to send
 * - rejected: Declined by WhatsApp (see rejectionReason)
 * - paused: Temporarily disabled by WhatsApp
 * - disabled: Permanently disabled
 */
export const TEMPLATE_APPROVAL_STATUSES = [
	"draft",
	"pending",
	"approved",
	"rejected",
	"paused",
	"disabled",
] as const;
export const TemplateApprovalStatusSchema = z.enum(TEMPLATE_APPROVAL_STATUSES);
export type TemplateApprovalStatus = z.infer<
	typeof TemplateApprovalStatusSchema
>;

/**
 * Statuses that allow template deletion.
 * Only draft and rejected templates can be deleted.
 */
export const DELETABLE_STATUSES = ["draft", "rejected"] as const;

/** Set for O(1) lookup with proper TypeScript inference for wider status types */
export const DELETABLE_STATUSES_SET = new Set<TemplateApprovalStatus>(
	DELETABLE_STATUSES,
);

/**
 * Supported Twilio Content API content types.
 * Maps to Twilio's ContentType enum.
 */
export const TEMPLATE_CONTENT_TYPES = [
	"twilio/text",
	"twilio/call-to-action",
	"twilio/quick-reply",
	"twilio/list-picker",
	"twilio/card",
	"twilio/carousel",
	"whatsapp/card",
	"whatsapp/flows",
	"twilio/catalog",
] as const;
export const TemplateContentTypeSchema = z.enum(TEMPLATE_CONTENT_TYPES);
export type TemplateContentType = z.infer<typeof TemplateContentTypeSchema>;

/**
 * Button types for interactive templates.
 */
export const TEMPLATE_BUTTON_TYPES = [
	"URL",
	"PHONE_NUMBER",
	"QUICK_REPLY",
] as const;
export const TemplateButtonTypeSchema = z.enum(TEMPLATE_BUTTON_TYPES);
export type TemplateButtonType = z.infer<typeof TemplateButtonTypeSchema>;

// ============================================================================
// Component Schemas
// ============================================================================

/**
 * A template variable placeholder (e.g., {{1}}, {{2}}).
 */
export const TemplateVariableSchema = z.object({
	/** Variable number (1-indexed) */
	index: z.number().int().positive(),
	/** Example value for WhatsApp approval */
	exampleValue: z.string().optional(),
});
export type TemplateVariable = z.infer<typeof TemplateVariableSchema>;

/**
 * A button within a template.
 */
export const TemplateButtonSchema = z.object({
	type: TemplateButtonTypeSchema,
	text: z.string(),
	/** Machine-readable payload returned by Twilio when the button is tapped (quick-reply only) */
	id: z.string().optional(),
	/** URL for URL buttons (may contain {{1}} variable) */
	url: z.string().optional(),
	/** Phone number for PHONE_NUMBER buttons */
	phoneNumber: z.string().optional(),
});
export type TemplateButton = z.infer<typeof TemplateButtonSchema>;

/**
 * Media header for card/carousel templates.
 */
export const TemplateMediaSchema = z.object({
	type: z.enum(["image", "video", "document"]),
	url: z.string().optional(),
});
export type TemplateMedia = z.infer<typeof TemplateMediaSchema>;

/**
 * WhatsApp flow content metadata.
 */
export const TemplateFlowSchema = z.object({
	flowId: z.string(),
	flowToken: z.string(),
	buttonText: z.string(),
	firstPageId: z.string().optional(),
	mediaUrl: z.string().optional(),
	subtitle: z.string().optional(),
});
export type TemplateFlow = z.infer<typeof TemplateFlowSchema>;

/**
 * Catalog item reference for catalog templates.
 */
export const TemplateCatalogItemSchema = z.object({
	id: z.string(),
	sectionTitle: z.string().optional(),
});
export type TemplateCatalogItem = z.infer<typeof TemplateCatalogItemSchema>;

/**
 * A card within a carousel template.
 */
export const TemplateCardSchema = z.object({
	title: z.string().optional(),
	body: z.string().optional(),
	media: TemplateMediaSchema.optional(),
	buttons: z.array(TemplateButtonSchema).optional(),
});
export type TemplateCard = z.infer<typeof TemplateCardSchema>;

/**
 * A list item within a list-picker template.
 */
export const TemplateListItemSchema = z.object({
	/** Display value for the item (max 24 chars) */
	item: z.string(),
	/** Unique item identifier, not visible to recipient (max 200 chars) */
	id: z.string(),
	/** Description of the item (max 72 chars) */
	description: z.string().optional(),
});
export type TemplateListItem = z.infer<typeof TemplateListItemSchema>;

// ============================================================================
// Template Entity Schema
// ============================================================================

/**
 * Base template object schema without refinements.
 * Used for .pick() operations (Zod 4 doesn't support .pick() on refined schemas).
 */
const TemplateBaseSchema = z.object({
	/** Twilio Content SID (HXxxxx) */
	sid: ContentSidSchema,
	/** Human-readable name (must be lowercase alphanumeric + underscores for WhatsApp) */
	friendlyName: z.string(),
	/** BCP-47 language code (e.g., "en", "es", "pt-BR") */
	language: z.string(),
	/** Template body text with variable placeholders */
	body: z.string(),
	/** Content type determining structure */
	contentType: TemplateContentTypeSchema,
	/** Extracted variables from body */
	variables: z.array(TemplateVariableSchema),
	/** Interactive buttons (for call-to-action, quick-reply, card types) */
	buttons: z.array(TemplateButtonSchema).optional(),
	/** Header text (for card/whatsapp-card types) */
	header: z.string().optional(),
	/** Footer text (for card/whatsapp-card types) */
	footer: z.string().optional(),
	/** Media attachment (for card types) */
	media: TemplateMediaSchema.optional(),
	/** Flow configuration for WhatsApp flow templates */
	flow: TemplateFlowSchema.optional(),
	/** Catalog ID for Twilio catalog templates */
	catalogId: z.string().optional(),
	/** Catalog title for Twilio catalog templates */
	catalogTitle: z.string().optional(),
	/** Catalog subtitle for Twilio catalog templates */
	catalogSubtitle: z.string().optional(),
	/** Catalog thumbnail item id for Twilio catalog templates */
	catalogThumbnailItemId: z.string().optional(),
	/** Static catalog items for Twilio catalog templates */
	catalogStaticItems: z.array(TemplateCatalogItemSchema).optional(),
	/** Placeholder string for dynamic catalog items */
	catalogDynamicItemsPlaceholder: z.string().optional(),
	/** Cards for carousel templates */
	cards: z.array(TemplateCardSchema).optional(),
	/** List items for list-picker templates */
	listItems: z.array(TemplateListItemSchema).optional(),
	/** Button text for list-picker templates */
	listPickerButton: z.string().optional(),
	/** WhatsApp approval status */
	approvalStatus: TemplateApprovalStatusSchema,
	/** Template category for WhatsApp */
	category: TemplateCategorySchema.optional(),
	/** Reason for rejection if status is "rejected" */
	rejectionReason: z.string().optional(),
	/** When template was created in Twilio */
	dateCreated: z.coerce.date(),
	/** When template was last modified in Twilio */
	dateUpdated: z.coerce.date(),
});

/** Maximum number of items allowed in a list-picker template */
const LIST_PICKER_MAX_ITEMS = 10;

type TemplateBase = z.infer<typeof TemplateBaseSchema>;

function refineListPicker(data: TemplateBase, ctx: z.RefinementCtx): void {
	if (!data.listItems || data.listItems.length === 0) {
		ctx.addIssue({
			code: z.ZodIssueCode.custom,
			message: "At least one item is required for list-picker templates.",
			path: ["listItems"],
		});
	} else if (data.listItems.length > LIST_PICKER_MAX_ITEMS) {
		ctx.addIssue({
			code: z.ZodIssueCode.custom,
			message: `Maximum ${LIST_PICKER_MAX_ITEMS} items allowed for list-picker templates.`,
			path: ["listItems"],
		});
	}

	if (!data.listPickerButton || data.listPickerButton.trim().length === 0) {
		ctx.addIssue({
			code: z.ZodIssueCode.custom,
			message: "Button text is required for list-picker templates.",
			path: ["listPickerButton"],
		});
	}
}

/**
 * Core template entity representing a Twilio Content template.
 * Includes refinements for content-type specific validation.
 */
export const TemplateSchema = TemplateBaseSchema.superRefine((data, ctx) => {
	if (data.contentType === "twilio/list-picker") {
		refineListPicker(data, ctx);
	}

	if (data.contentType === "whatsapp/flows" && !data.flow) {
		ctx.addIssue({
			code: z.ZodIssueCode.custom,
			message: "Flow configuration is required for whatsapp/flows templates.",
			path: ["flow"],
		});
	}

	if (data.contentType === "twilio/catalog" && !data.catalogId) {
		ctx.addIssue({
			code: z.ZodIssueCode.custom,
			message: "Catalog ID is required for twilio/catalog templates.",
			path: ["catalogId"],
		});
	}
});

/** Template with branded ContentSid type */
export interface Template extends Omit<z.infer<typeof TemplateSchema>, "sid"> {
	sid: ContentSid;
}

// ============================================================================
// Template Summary Schema
// ============================================================================

/**
 * Summary view for template lists.
 * Picks common fields from Template and adds variableCount.
 * Uses TemplateBaseSchema for .pick() (Zod 4 doesn't support .pick() on refined schemas).
 */
export const TemplateSummarySchema = TemplateBaseSchema.pick({
	sid: true,
	friendlyName: true,
	language: true,
	contentType: true,
	approvalStatus: true,
	category: true,
	dateCreated: true,
	dateUpdated: true,
}).extend({
	variableCount: z.number().int().nonnegative(),
});

/** TemplateSummary with branded ContentSid type */
export interface TemplateSummary
	extends Omit<z.infer<typeof TemplateSummarySchema>, "sid"> {
	sid: ContentSid;
}

/**
 * Zod schema for validating cached template summary lists.
 * Uses transform to produce TemplateSummary[] with branded ContentSid.
 */
export const TemplateSummaryListSchema = z
	.array(TemplateSummarySchema)
	.transform((items): TemplateSummary[] =>
		items.map((item) => ({
			...item,
			sid: item.sid as ContentSid,
		})),
	);

/**
 * Input for creating a new text template.
 */
export interface CreateTextTemplateInput {
	friendlyName: string;
	language: string;
	body: string;
	category: TemplateCategory;
	variables?: TemplateVariable[];
}

/**
 * Input for creating a call-to-action template.
 */
export interface CreateCallToActionTemplateInput {
	friendlyName: string;
	language: string;
	body: string;
	category: TemplateCategory;
	buttons: TemplateButton[];
	variables?: TemplateVariable[];
}

/**
 * Input for creating a quick-reply template.
 */
export interface CreateQuickReplyTemplateInput {
	friendlyName: string;
	language: string;
	body: string;
	category: TemplateCategory;
	/** Quick reply button texts (max 3) */
	quickReplies: string[];
	variables?: TemplateVariable[];
}

/**
 * Input for creating a card template.
 */
export interface CreateCardTemplateInput {
	friendlyName: string;
	language: string;
	title?: string;
	body: string;
	footer?: string;
	media?: TemplateMedia;
	buttons?: TemplateButton[];
	category: TemplateCategory;
	variables?: TemplateVariable[];
}

/**
 * Input for creating a carousel template.
 */
export interface CreateCarouselTemplateInput {
	friendlyName: string;
	language: string;
	body: string;
	cards: TemplateCard[];
	category: TemplateCategory;
	variables?: TemplateVariable[];
}

/**
 * Input for creating a list-picker template.
 */
export interface CreateListPickerTemplateInput {
	friendlyName: string;
	language: string;
	body: string;
	/** Display value for the primary button */
	button: string;
	/** List items (1-10) */
	items: TemplateListItem[];
	category: TemplateCategory;
	variables?: TemplateVariable[];
}

/**
 * Input for creating a WhatsApp flow template.
 */
export interface CreateFlowTemplateInput {
	friendlyName: string;
	language: string;
	body: string;
	category: TemplateCategory;
	flow: TemplateFlow;
	variables?: TemplateVariable[];
}

/**
 * Input for creating a Twilio catalog template.
 * catalogId is required per Twilio API requirements.
 */
export interface CreateCatalogTemplateInput {
	friendlyName: string;
	language: string;
	body: string;
	category: TemplateCategory;
	catalogId: string;
	catalogTitle?: string;
	catalogSubtitle?: string;
	catalogThumbnailItemId?: string;
	catalogStaticItems?: TemplateCatalogItem[];
	catalogDynamicItemsPlaceholder?: string;
	variables?: TemplateVariable[];
}

/**
 * Union type for all template creation inputs.
 */
export type CreateTemplateInput =
	| ({ type: "text" } & CreateTextTemplateInput)
	| ({ type: "call-to-action" } & CreateCallToActionTemplateInput)
	| ({ type: "quick-reply" } & CreateQuickReplyTemplateInput)
	| ({ type: "list-picker" } & CreateListPickerTemplateInput)
	| ({ type: "card" } & CreateCardTemplateInput)
	| ({ type: "carousel" } & CreateCarouselTemplateInput)
	| ({ type: "flow" } & CreateFlowTemplateInput)
	| ({ type: "catalog" } & CreateCatalogTemplateInput);

/**
 * Extracts variable placeholders from template text.
 * Variables are in the format {{1}}, {{2}}, etc.
 */
export function extractVariables(text: string): TemplateVariable[] {
	const variableRegex = /\{\{(\d+)\}\}/g;
	const variables: Map<number, TemplateVariable> = new Map();

	let match = variableRegex.exec(text);
	while (match !== null) {
		const captured = match[1];
		if (captured !== undefined) {
			const index = Number.parseInt(captured, 10);
			if (!variables.has(index)) {
				variables.set(index, { index });
			}
		}
		match = variableRegex.exec(text);
	}

	return Array.from(variables.values()).sort((a, b) => a.index - b.index);
}

/**
 * Replaces variable placeholders with provided values.
 */
export function substituteVariables(
	text: string,
	values: Record<number, string>,
): string {
	return text.replace(/\{\{(\d+)\}\}/g, (match, indexStr) => {
		const index = Number.parseInt(indexStr, 10);
		return values[index] ?? match;
	});
}

// ============================================================================
// Named Variables (for UI display and conversion)
// ============================================================================

/**
 * A named variable from user input (e.g., {{customer_name}}).
 * Maps to Twilio's numeric format during submission.
 */
export interface NamedVariable {
	/** Display name from user input (e.g., "customer_name") */
	name: string;
	/** Numeric index for Twilio API (1-indexed) */
	index: number;
}

/**
 * Extracts named variables from template text.
 * Variables are in the format {{name}} where name is alphanumeric with underscores.
 * Returns variables in order of first appearance, deduplicated by name.
 */
export function extractNamedVariables(text: string): NamedVariable[] {
	const variableRegex = /\{\{([a-zA-Z_][a-zA-Z0-9_]*)\}\}/g;
	const seen = new Map<string, number>();
	let currentIndex = 1;

	let match = variableRegex.exec(text);
	while (match !== null) {
		const name = match[1];
		if (name !== undefined && !seen.has(name)) {
			seen.set(name, currentIndex);
			currentIndex++;
		}
		match = variableRegex.exec(text);
	}

	return Array.from(seen.entries()).map(([name, index]) => ({ name, index }));
}

/**
 * Converts a body with named variables to Twilio's numeric format.
 * E.g., "Hello {{customer_name}}" -> "Hello {{1}}"
 */
export function convertNamedToNumericBody(
	body: string,
	variables: NamedVariable[],
): string {
	// Build name -> index map
	const nameToIndex = new Map(variables.map((v) => [v.name, v.index]));

	// Replace named variables with numeric ones
	return body.replace(
		/\{\{([a-zA-Z_][a-zA-Z0-9_]*)\}\}/g,
		(match, name: string) => {
			const index = nameToIndex.get(name);
			return index !== undefined ? `{{${index}}}` : match;
		},
	);
}

/**
 * Creates a TemplateSummary from a full Template.
 */
export function toTemplateSummary(template: Template): TemplateSummary {
	const summary: TemplateSummary = {
		sid: template.sid,
		friendlyName: template.friendlyName,
		language: template.language,
		contentType: template.contentType,
		approvalStatus: template.approvalStatus,
		variableCount: template.variables.length,
		dateCreated: template.dateCreated,
		dateUpdated: template.dateUpdated,
	};
	if (template.category) {
		summary.category = template.category;
	}
	return summary;
}
