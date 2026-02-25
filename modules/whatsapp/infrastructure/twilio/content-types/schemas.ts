import { z } from "zod";
import {
	TemplateCatalogItemSchema,
	TemplateListItemSchema,
} from "../../../domain";

/** Schema for action buttons used in various content types */
export const TwilioActionSchema = z.object({
	type: z.string(),
	title: z.string().optional(),
	url: z.string().optional(),
	phone: z.string().optional(),
});

/** Schema for twilio/text content */
export const TwilioTextContentSchema = z.object({
	body: z.string().optional(),
	variables: z.record(z.string(), z.string()).optional(),
});

/** Schema for twilio/call-to-action content */
export const TwilioCallToActionContentSchema = z.object({
	body: z.string().optional(),
	actions: z.array(TwilioActionSchema).optional(),
});

/** Schema for twilio/quick-reply content - matches Twilio SDK QuickReplyAction type */
export const TwilioQuickReplyContentSchema = z.object({
	body: z.string().optional(),
	actions: z
		.array(
			z.object({
				type: z.string().optional(),
				title: z.string(),
				id: z.string().optional(),
			}),
		)
		.optional(),
});

/**
 * Schema for list-picker item.
 * Reuses domain TemplateListItemSchema with passthrough to allow extra Twilio fields.
 */
export const TwilioListPickerItemSchema = TemplateListItemSchema.passthrough();

/** Schema for twilio/list-picker content */
export const TwilioListPickerContentSchema = z.object({
	body: z.string().optional(),
	button: z.string().optional(),
	items: z.array(TwilioListPickerItemSchema).optional(),
});

/** Schema for catalog item */
export const TwilioCatalogItemSchema = TemplateCatalogItemSchema.extend({
	section_title: z.string().optional(),
}).passthrough();

/** Schema for twilio/catalog content */
export const TwilioCatalogContentSchema = z
	.object({
		body: z.string().optional(),
		catalog_id: z.string().optional(),
		id: z.string().optional(),
		title: z.string().optional(),
		subtitle: z.string().optional(),
		thumbnail_item_id: z.string().optional(),
		thumbnailItemId: z.string().optional(),
		items: z.array(TwilioCatalogItemSchema).optional(),
		dynamic_items: z.string().optional(),
		dynamicItems: z.string().optional(),
	})
	.passthrough();

/** Schema for whatsapp/flows action */
export const WhatsAppFlowActionSchema = z.object({
	type: z.string().optional(),
	flow_id: z.string().optional(),
	flow_token: z.string().optional(),
	title: z.string().optional(),
	first_page_id: z.string().optional(),
});

/** Schema for whatsapp/flows content */
export const WhatsAppFlowsContentSchema = z
	.object({
		body: z.string().optional(),
		actions: z.array(WhatsAppFlowActionSchema).optional(),
		media: z.string().optional(),
		subtitle: z.string().optional(),
		buttonText: z.string().optional(),
		flowId: z.string().optional(),
		flowToken: z.string().optional(),
		flowFirstPageId: z.string().optional(),
		mediaUrl: z.string().optional(),
	})
	.passthrough();

/** Shared schema for card with actions (used by twilio/card and carousel cards) */
const CardWithActionsSchema = z.object({
	title: z.string().optional(),
	body: z.string().optional(),
	media: z.array(z.string()).optional(),
	actions: z.array(TwilioActionSchema).optional(),
});

/** Schema for twilio/card content */
export const TwilioCardContentSchema = CardWithActionsSchema;

/** Schema for carousel card */
export const CarouselCardSchema = CardWithActionsSchema;

/** Schema for whatsapp/card header */
export const WhatsAppCardHeaderSchema = z.object({
	type: z.string().optional(),
	text: z.string().optional(),
	url: z.string().optional(),
});

/** Schema for whatsapp/card content */
export const WhatsAppCardContentSchema = z.object({
	header: WhatsAppCardHeaderSchema.optional(),
	body: z.string().optional(),
	footer: z.string().optional(),
	actions: z.array(TwilioActionSchema).optional(),
});

/** Schema for twilio/carousel content */
export const TwilioCarouselContentSchema = z.object({
	body: z.string().optional(),
	cards: z.array(CarouselCardSchema).optional(),
});

/** Schema for WhatsApp approval info */
export const WhatsAppApprovalInfoSchema = z.object({
	status: z.string().optional(),
	category: z.string().optional(),
	rejection_reason: z.string().optional(),
});

/** Schema for approval requests (v2 API) */
export const ApprovalRequestsSchema = z.object({
	whatsapp: WhatsAppApprovalInfoSchema.optional(),
});

/** Media type enum for validation */
export const MediaTypeSchema = z.enum(["image", "video", "document"]);

/** Schema for content.types object (Record<string, unknown>) */
export const ContentTypesSchema = z.record(
	z.string(),
	z.object({}).passthrough(),
);
