import type { ContentInstance } from "twilio/lib/rest/content/v1/content";
import type { ApprovalFetchInstance } from "twilio/lib/rest/content/v1/content/approvalFetch";
import type { ContentAndApprovalsInstance } from "twilio/lib/rest/content/v2/contentAndApprovals";
import { createLogger } from "@/modules/kernel/observability";
import type {
	ContentSid,
	Template,
	TemplateContentType,
} from "../../../domain";
import { parseContentSid } from "../../../domain";
import {
	extractApprovalFromV2,
	mapApprovalStatus,
	mapWhatsappCategory,
	parseWhatsAppApprovalInfo,
	type WhatsAppApprovalInfo,
} from "./approval-mapping";
import { findPrimaryContentType } from "./content-type-selection";
import { extractBody } from "./extractors/body";
import { extractButtons } from "./extractors/buttons";
import { extractCards } from "./extractors/cards";
import { extractCatalogDetails } from "./extractors/catalog";
import { extractFlow } from "./extractors/flow";
import { extractFooter, extractHeader } from "./extractors/header-footer";
import { extractListItems, extractListPickerButton } from "./extractors/list";
import { extractMedia } from "./extractors/media";
import { extractVariablesWithExamples } from "./extractors/variables";
import { ContentTypesSchema } from "./schemas";

const logger = createLogger("template-mapper");

/** Parameters for building a template from parsed content */
interface BuildTemplateParams {
	sid: ContentSid;
	friendlyName: string;
	language: string;
	types: Record<string, unknown>;
	body: string;
	contentType: TemplateContentType;
	whatsappApproval: WhatsAppApprovalInfo | undefined;
	dateCreated: Date;
	dateUpdated: Date;
}

type TemplatePartial = Partial<Template>;

function withButtons(types: Record<string, unknown>): TemplatePartial {
	const buttons = extractButtons(types);
	return buttons.length > 0 ? { buttons } : {};
}

function withHeader(types: Record<string, unknown>): TemplatePartial {
	const header = extractHeader(types);
	return header ? { header } : {};
}

function withFooter(types: Record<string, unknown>): TemplatePartial {
	const footer = extractFooter(types);
	return footer ? { footer } : {};
}

function withMedia(types: Record<string, unknown>): TemplatePartial {
	const media = extractMedia(types);
	return media ? { media } : {};
}

function withFlow(types: Record<string, unknown>): TemplatePartial {
	const flow = extractFlow(types);
	return flow ? { flow } : {};
}

function withCatalogDetails(types: Record<string, unknown>): TemplatePartial {
	return extractCatalogDetails(types) ?? {};
}

function withCards(types: Record<string, unknown>): TemplatePartial {
	const cards = extractCards(types);
	return cards ? { cards } : {};
}

function withListItems(types: Record<string, unknown>): TemplatePartial {
	const listItems = extractListItems(types);
	return listItems ? { listItems } : {};
}

function withListPickerButton(types: Record<string, unknown>): TemplatePartial {
	const listPickerButton = extractListPickerButton(types);
	return listPickerButton ? { listPickerButton } : {};
}

function withWhatsappApproval(
	whatsappApproval: WhatsAppApprovalInfo | undefined,
): TemplatePartial {
	const partial: TemplatePartial = {};
	const category = mapWhatsappCategory(whatsappApproval?.category);
	if (category) {
		partial.category = category;
	}
	if (whatsappApproval?.rejection_reason) {
		partial.rejectionReason = whatsappApproval.rejection_reason;
	}
	return partial;
}

/**
 * Builds a Template from parsed content and approval info.
 * Shared by both v1 and v2 content mapping functions.
 */
function buildTemplateFromParsedContent(params: BuildTemplateParams): Template {
	const {
		sid,
		friendlyName,
		language,
		types,
		body,
		contentType,
		whatsappApproval,
		dateCreated,
		dateUpdated,
	} = params;

	const baseTemplate: Template = {
		sid,
		friendlyName,
		language,
		body,
		contentType,
		variables: extractVariablesWithExamples(types, body),
		approvalStatus: mapApprovalStatus(whatsappApproval?.status),
		dateCreated,
		dateUpdated,
	};

	const optionalFields: TemplatePartial = {
		...withButtons(types),
		...withHeader(types),
		...withFooter(types),
		...withMedia(types),
		...withFlow(types),
		...withCatalogDetails(types),
		...withCards(types),
		...withListItems(types),
		...withListPickerButton(types),
		...withWhatsappApproval(whatsappApproval),
	};

	return {
		...baseTemplate,
		...optionalFields,
	};
}

/**
 * Converts a Twilio ContentInstance to our Template domain type.
 */
export function mapTwilioContentToTemplate(
	content: ContentInstance,
	approval?: ApprovalFetchInstance,
): Template {
	const types = content.types;
	// https://www.twilio.com/docs/content-api/content-types-overview
	// e.g. twilio/text
	// Prefer rich content types over twilio/text when both are present
	const contentType = findPrimaryContentType(types);
	const body = extractBody(types, contentType);

	// Parse whatsapp approval info (SDK types it as Record<string, object>)
	const whatsappApproval = parseWhatsAppApprovalInfo(approval?.whatsapp);

	// jscpd:ignore-start (intentional similarity with mapV2ContentToTemplate)
	return buildTemplateFromParsedContent({
		sid: parseContentSid(content.sid),
		friendlyName: content.friendlyName,
		language: content.language,
		types,
		body,
		contentType,
		whatsappApproval,
		dateCreated: content.dateCreated,
		dateUpdated: content.dateUpdated,
	});
	// jscpd:ignore-end
}

/**
 * Converts a Twilio v2 ContentAndApprovalsInstance to our Template domain type.
 * This is more efficient than the v1 approach as it includes approval data.
 */
export function mapV2ContentToTemplate(
	content: ContentAndApprovalsInstance,
): Template {
	const parsedTypes = ContentTypesSchema.safeParse(content.types);
	const types = parsedTypes.success ? parsedTypes.data : {};
	if (!parsedTypes.success) {
		logger.warn({
			event: "twilio.content.parse-failed",
			details: {
				sid: content.sid,
				friendlyName: content.friendlyName,
				parseError: parsedTypes.error.flatten(),
			},
		});
	}
	// Prefer rich content types over twilio/text when both are present
	const contentType = findPrimaryContentType(types);
	const body = extractBody(types, contentType);

	const whatsappApproval = extractApprovalFromV2(content);

	return buildTemplateFromParsedContent({
		sid: parseContentSid(content.sid),
		friendlyName: content.friendlyName,
		language: content.language,
		types,
		body,
		contentType,
		whatsappApproval,
		dateCreated: content.dateCreated,
		dateUpdated: content.dateUpdated,
	});
}
