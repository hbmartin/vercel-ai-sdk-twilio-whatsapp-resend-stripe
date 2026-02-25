import { type NonEmptyArray, ValidationError } from "@/modules/kernel/domain";
import type {
	TemplateButton,
	TemplateCard,
	TemplateCatalogItem,
	TemplateFlow,
	TemplateListItem,
	TemplateMedia,
	TemplateVariable,
} from "../../../domain";
import { mapDomainButtonsToTwilioActions } from "./buttons";

/**
 * Builds a variables object from template variables for Twilio API.
 * Returns undefined if no variables are provided.
 */
function buildVariablesObject(
	variables: TemplateVariable[] | undefined,
): Record<string, string> | undefined {
	if (!variables || variables.length === 0) {
		return;
	}
	return Object.fromEntries(
		variables.map((v) => [String(v.index), v.exampleValue ?? `{{${v.index}}}`]),
	);
}

/**
 * Returns a spread-friendly object with variables if present.
 */
function withVariables(
	variables: TemplateVariable[] | undefined,
): { variables: Record<string, string> } | Record<string, never> {
	const variablesObj = buildVariablesObject(variables);
	return variablesObj ? { variables: variablesObj } : {};
}

/** Common base fields shared across all content types */
interface BuildContentTypesBase {
	body: string;
	variables?: TemplateVariable[];
}

/** Parameters for building twilio/text content */
interface BuildTextContentParams extends BuildContentTypesBase {
	contentType: "twilio/text";
}

/** Parameters for building twilio/call-to-action content */
interface BuildCallToActionContentParams extends BuildContentTypesBase {
	contentType: "twilio/call-to-action";
	buttons: TemplateButton[];
}

/** Base fields for twilio/quick-reply content */
interface BuildQuickReplyContentBase extends BuildContentTypesBase {
	contentType: "twilio/quick-reply";
}

/**
 * Parameters for building twilio/quick-reply content.
 * At least one of quickReplies or buttons must be provided with non-empty data.
 * Twilio API requires 1-10 actions.
 */
type BuildQuickReplyContentParams = BuildQuickReplyContentBase &
	(
		| { quickReplies: NonEmptyArray<string>; buttons?: TemplateButton[] }
		| { quickReplies?: undefined; buttons: NonEmptyArray<TemplateButton> }
	);

/**
 * Parameters for building twilio/list-picker content.
 * Twilio API requires 1-10 list items.
 */
interface BuildListPickerContentParams extends BuildContentTypesBase {
	contentType: "twilio/list-picker";
	/** List items (1-10 required). Twilio API rejects empty arrays. */
	listItems: NonEmptyArray<TemplateListItem>;
	listPickerButton?: string;
}

/** Parameters for building twilio/card content */
interface BuildCardContentParams extends BuildContentTypesBase {
	contentType: "twilio/card";
	header?: string;
	media?: TemplateMedia;
	buttons?: TemplateButton[];
}

/** Base fields for whatsapp/card content */
interface BuildWhatsAppCardContentBase extends BuildContentTypesBase {
	contentType: "whatsapp/card";
	footer?: string;
	buttons?: TemplateButton[];
}

/**
 * Parameters for building whatsapp/card content.
 * WhatsApp allows exactly one header type: text header OR media, but not both.
 * This discriminated union enforces mutual exclusivity at the type level.
 */
type BuildWhatsAppCardContentParams = BuildWhatsAppCardContentBase &
	(
		| { header: string; media?: never }
		| { media: TemplateMedia; header?: never }
		| { header?: never; media?: never }
	);

/** Parameters for building twilio/carousel content */
interface BuildCarouselContentParams extends BuildContentTypesBase {
	contentType: "twilio/carousel";
	/** Cards (1+ required). Twilio API rejects empty arrays. */
	cards: NonEmptyArray<TemplateCard>;
}

/** Parameters for building whatsapp/flows content */
interface BuildFlowContentParams extends BuildContentTypesBase {
	contentType: "whatsapp/flows";
	flow: TemplateFlow;
}

/** Parameters for building twilio/catalog content. catalogId is required per Twilio API. */
interface BuildCatalogContentParams extends BuildContentTypesBase {
	contentType: "twilio/catalog";
	catalogId: string;
	catalogTitle?: string;
	catalogSubtitle?: string;
	catalogThumbnailItemId?: string;
	catalogStaticItems?: TemplateCatalogItem[];
	catalogDynamicItemsPlaceholder?: string;
}

/**
 * Discriminated union for building Twilio content types.
 * Each content type has specific required/optional fields.
 */
export type BuildTwilioContentTypesParams =
	| BuildTextContentParams
	| BuildCallToActionContentParams
	| BuildQuickReplyContentParams
	| BuildListPickerContentParams
	| BuildCardContentParams
	| BuildWhatsAppCardContentParams
	| BuildCarouselContentParams
	| BuildFlowContentParams
	| BuildCatalogContentParams;

/**
 * Builds Twilio content types object from our domain types.
 */
type ContentType = BuildTwilioContentTypesParams["contentType"];

type ContentTypeBuilder<TContentType extends ContentType> = (
	params: Extract<BuildTwilioContentTypesParams, { contentType: TContentType }>,
) => Record<string, unknown>;

const buildTextContent: ContentTypeBuilder<"twilio/text"> = (params) => ({
	"twilio/text": {
		body: params.body,
		...withVariables(params.variables),
	},
});

const buildCallToActionContent: ContentTypeBuilder<"twilio/call-to-action"> = (
	params,
) => ({
	"twilio/call-to-action": {
		body: params.body,
		actions: mapDomainButtonsToTwilioActions(params.buttons),
		...withVariables(params.variables),
	},
});

const buildQuickReplyContent: ContentTypeBuilder<"twilio/quick-reply"> = (
	params,
) => {
	const actions =
		params.quickReplies?.map((text) => ({
			type: "QUICK_REPLY" as const,
			title: text,
		})) ??
		params.buttons?.map((btn) => ({
			type: "QUICK_REPLY" as const,
			title: btn.text,
			...(btn.id !== undefined && { id: btn.id }),
		}));

	if (!actions || actions.length === 0) {
		throw new ValidationError(
			"twilio/quick-reply payload requires at least one action (quickReplies or buttons must be provided)",
			{ fieldErrors: { actions: ["At least one action is required"] } },
		);
	}
	if (actions.length > 10) {
		throw new ValidationError(
			`twilio/quick-reply payload requires 1-10 actions, but received ${actions.length}`,
			{ fieldErrors: { actions: ["Maximum 10 actions allowed"] } },
		);
	}

	return {
		"twilio/quick-reply": {
			body: params.body,
			actions,
			...withVariables(params.variables),
		},
	};
};

const buildListPickerContent: ContentTypeBuilder<"twilio/list-picker"> = (
	params,
) => {
	if (params.listItems.length === 0) {
		throw new ValidationError(
			"twilio/list-picker payload requires at least one list item",
			{
				fieldErrors: { listItems: ["At least one list item is required"] },
			},
		);
	}
	if (params.listItems.length > 10) {
		throw new ValidationError(
			`twilio/list-picker payload requires 1-10 list items, but received ${params.listItems.length}`,
			{ fieldErrors: { listItems: ["Maximum 10 list items allowed"] } },
		);
	}

	return {
		"twilio/list-picker": {
			body: params.body,
			button: params.listPickerButton ?? "Select",
			items: params.listItems.map((item) => ({
				item: item.item,
				id: item.id,
				...(item.description && { description: item.description }),
			})),
			...withVariables(params.variables),
		},
	};
};

const buildCardContent: ContentTypeBuilder<"twilio/card"> = (params) => {
	const cardActions = mapDomainButtonsToTwilioActions(params.buttons);
	return {
		"twilio/card": {
			...(params.header && { title: params.header }),
			body: params.body,
			...(params.media && { media: [params.media.url] }),
			...(cardActions.length > 0 && { actions: cardActions }),
			...withVariables(params.variables),
		},
	};
};

const buildWhatsAppCardContent: ContentTypeBuilder<"whatsapp/card"> = (
	params,
) => {
	if (params.header && params.media) {
		throw new ValidationError(
			"whatsapp/card allows exactly one header type: text header OR media, but not both",
			{
				fieldErrors: {
					header: ["Cannot have both text header and media"],
					media: ["Cannot have both text header and media"],
				},
			},
		);
	}

	const waActions = mapDomainButtonsToTwilioActions(params.buttons);

	let headerObj: Record<string, unknown> = {};
	if (params.header) {
		headerObj = { header: { type: "text", text: params.header } };
	} else if (params.media) {
		headerObj = { header: { type: params.media.type, url: params.media.url } };
	}

	return {
		"whatsapp/card": {
			...headerObj,
			body: params.body,
			...(params.footer && { footer: params.footer }),
			...(waActions.length > 0 && { actions: waActions }),
			...withVariables(params.variables),
		},
	};
};

const buildCarouselContent: ContentTypeBuilder<"twilio/carousel"> = (
	params,
) => {
	if (params.cards.length === 0) {
		throw new ValidationError(
			"twilio/carousel payload requires at least one card",
			{ fieldErrors: { cards: ["At least one card is required"] } },
		);
	}

	return {
		"twilio/carousel": {
			body: params.body,
			cards: params.cards.map((card) => {
				const cardBtnActions = mapDomainButtonsToTwilioActions(card.buttons);
				return {
					...(card.title && { title: card.title }),
					...(card.body && { body: card.body }),
					...(card.media && { media: [card.media.url] }),
					...(cardBtnActions.length > 0 && { actions: cardBtnActions }),
				};
			}),
			...withVariables(params.variables),
		},
	};
};

const buildFlowContent: ContentTypeBuilder<"whatsapp/flows"> = (params) => ({
	"whatsapp/flows": {
		body: params.body,
		buttonText: params.flow.buttonText,
		flowId: params.flow.flowId,
		...(params.flow.flowToken && { flowToken: params.flow.flowToken }),
		...(params.flow.firstPageId && {
			flowFirstPageId: params.flow.firstPageId,
		}),
		...(params.flow.mediaUrl && { mediaUrl: params.flow.mediaUrl }),
		...(params.flow.subtitle && { subtitle: params.flow.subtitle }),
		...withVariables(params.variables),
	},
});

const buildCatalogContent: ContentTypeBuilder<"twilio/catalog"> = (params) => ({
	"twilio/catalog": {
		body: params.body,
		catalog_id: params.catalogId,
		...(params.catalogTitle && { title: params.catalogTitle }),
		...(params.catalogSubtitle && { subtitle: params.catalogSubtitle }),
		...(params.catalogThumbnailItemId && {
			thumbnail_item_id: params.catalogThumbnailItemId,
		}),
		...(params.catalogStaticItems && {
			items: params.catalogStaticItems.map((item) => ({
				id: item.id,
				...(item.sectionTitle && { section_title: item.sectionTitle }),
			})),
		}),
		...(params.catalogDynamicItemsPlaceholder && {
			dynamic_items: params.catalogDynamicItemsPlaceholder,
		}),
		...withVariables(params.variables),
	},
});

const contentTypeBuilders: { [K in ContentType]: ContentTypeBuilder<K> } = {
	"twilio/text": buildTextContent,
	"twilio/call-to-action": buildCallToActionContent,
	"twilio/quick-reply": buildQuickReplyContent,
	"twilio/list-picker": buildListPickerContent,
	"twilio/card": buildCardContent,
	"whatsapp/card": buildWhatsAppCardContent,
	"twilio/carousel": buildCarouselContent,
	"whatsapp/flows": buildFlowContent,
	"twilio/catalog": buildCatalogContent,
};

export function buildTwilioContentTypes<TContentType extends ContentType>(
	params: Extract<BuildTwilioContentTypesParams, { contentType: TContentType }>,
): Record<string, unknown> {
	const builder = contentTypeBuilders[params.contentType];
	return builder(params);
}
