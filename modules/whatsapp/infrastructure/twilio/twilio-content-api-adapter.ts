/**
 * Twilio Content API Adapter
 *
 * Implements the ContentTemplatePort using Twilio's Content API.
 * Handles template CRUD operations and approval submission.
 */

import { RestException } from "twilio";
import { ContentApprovalRequest } from "twilio/lib/rest/content/v1/content/approvalCreate";
import type { ApprovalFetchInstance } from "twilio/lib/rest/content/v1/content/approvalFetch";
import {
	asMessageSid,
	ConfigurationError,
	isAppError,
	type NonEmptyArray,
	ValidationError,
} from "@/modules/kernel/domain";
import { createLogger } from "@/modules/kernel/observability";
import type {
	ContentTemplatePort,
	SendTemplateMessageParams,
} from "../../application/ports/content-template-port";
import type {
	ContentSid,
	CreateTemplateInput,
	TemplateCategory,
	TemplateVariable,
	WhatsAppNumber,
} from "../../domain";
import {
	extractVariables,
	TwilioContentApiError,
	toTemplateSummary,
} from "../../domain";
import { buildTwilioContentTypes } from "./content-types/build-content-types";
import {
	mapTwilioContentToTemplate,
	mapV2ContentToTemplate,
} from "./content-types/template-mapper";
import { createTwilioClient, type TwilioClient } from "./twilio-client-factory";

const logger = createLogger("twilio-content-api-adapter");

/**
 * Asserts that an array is non-empty and narrows the type.
 * Throws if the array is empty (should be prevented by domain validation).
 */
function assertNonEmpty<T>(items: T[], errorMessage: string): NonEmptyArray<T> {
	if (items.length === 0) {
		throw new ValidationError(errorMessage, {
			formErrors: [errorMessage],
		});
	}
	return items as NonEmptyArray<T>;
}

export interface CreateContentTemplateAdapterDependencies {
	client?: TwilioClient;
}

/**
 * Converts a Twilio RestException to our domain error.
 */
function adaptTwilioError(
	error: unknown,
	operation: string,
): TwilioContentApiError {
	if (error instanceof RestException) {
		const params: {
			message: string;
			twilioCode?: number;
			twilioMoreInfo?: string;
			cause?: string;
		} = {
			message: `Twilio Content API error during ${operation}: ${error.message}`,
			cause: error.message,
		};
		if (error.code !== undefined) {
			params.twilioCode = error.code;
		}
		if (error.moreInfo !== undefined) {
			params.twilioMoreInfo = error.moreInfo;
		}
		return new TwilioContentApiError(params);
	}

	if (error instanceof Error) {
		return new TwilioContentApiError({
			message: `Unexpected error during ${operation}: ${error.message}`,
			cause: error.message,
		});
	}

	return new TwilioContentApiError({
		message: `Unknown error during ${operation}`,
	});
}

function buildCreateTemplateVariables(input: CreateTemplateInput): {
	variables: TemplateVariable[];
	variablesObj: Record<string, string>;
} {
	const variables = input.variables ?? extractVariables(input.body);
	const variablesObj: Record<string, string> = {};
	for (const variable of variables) {
		variablesObj[String(variable.index)] =
			variable.exampleValue ?? `{{${variable.index}}}`;
	}
	return { variables, variablesObj };
}

function buildCreateTemplatePayload(input: CreateTemplateInput): {
	friendlyName: string;
	language: string;
	types: Record<string, unknown>;
	variables?: Record<string, string>;
} {
	const { variables, variablesObj } = buildCreateTemplateVariables(input);
	const contentTypes = buildCreateContentTypes(input, variables);
	if (Object.keys(variablesObj).length > 0) {
		return {
			friendlyName: input.friendlyName,
			language: input.language,
			types: contentTypes,
			variables: variablesObj,
		};
	}
	return {
		friendlyName: input.friendlyName,
		language: input.language,
		types: contentTypes,
	};
}

function handleCreateTemplateError(params: {
	error: unknown;
	friendlyName: string;
}): never {
	const { error, friendlyName } = params;
	if (error instanceof ValidationError || error instanceof ConfigurationError) {
		throw error;
	}
	logger.error({
		event: "content_api.create_template.failed",
		details: { friendlyName },
		error: error instanceof Error ? error.message : "Unknown error",
	});
	throw adaptTwilioError(error, "createTemplate");
}

interface TemplateMessageOptions {
	to: WhatsAppNumber;
	contentSid: string;
	contentVariables?: string;
	from?: string;
	messagingServiceSid?: string;
}

function buildContentVariablesPayload(
	contentVariables: SendTemplateMessageParams["contentVariables"],
): string | undefined {
	if (!contentVariables || Object.keys(contentVariables).length === 0) {
		return undefined;
	}
	return JSON.stringify(contentVariables);
}

function formatWhatsAppSender(from: string): string {
	return from.startsWith("whatsapp:") ? from : `whatsapp:${from}`;
}

function buildTemplateMessageOptions(
	params: SendTemplateMessageParams,
): TemplateMessageOptions {
	const contentVariables = buildContentVariablesPayload(
		params.contentVariables,
	);
	const messageOptions: TemplateMessageOptions = {
		to: params.to,
		contentSid: params.contentSid,
		...(contentVariables ? { contentVariables } : {}),
		...(params.from ? { from: formatWhatsAppSender(params.from) } : {}),
		...(params.messagingServiceSid
			? { messagingServiceSid: params.messagingServiceSid }
			: {}),
	};

	if (!(messageOptions.from || messageOptions.messagingServiceSid)) {
		throw new ConfigurationError(
			"Either 'from' or 'messagingServiceSid' must be provided to send a message",
		);
	}

	return messageOptions;
}

function createListTemplatesOperation(
	client: TwilioClient,
): ContentTemplatePort["listTemplates"] {
	return async () => {
		logger.info({ event: "content_api.list_templates.start" });

		try {
			// Use v2 API which includes approval data in a single call
			const contentsWithApprovals =
				await client.content.v2.contentAndApprovals.list();

			const templates = contentsWithApprovals.map((content) =>
				toTemplateSummary(mapV2ContentToTemplate(content)),
			);

			logger.info({
				event: "content_api.list_templates.success",
				details: { count: templates.length },
			});

			return templates;
		} catch (error) {
			logger.error({
				event: "content_api.list_templates.failed",
				error: error instanceof Error ? error.message : "Unknown error",
			});
			throw adaptTwilioError(error, "listTemplates");
		}
	};
}

function createGetTemplateOperation(
	client: TwilioClient,
): ContentTemplatePort["getTemplate"] {
	return async (sid: ContentSid) => {
		logger.info({
			event: "content_api.get_template.start",
			details: { sid },
		});

		try {
			const content = await client.content.v1.contents(sid).fetch();

			let approval: ApprovalFetchInstance | undefined;
			try {
				approval = await client.content.v1
					.contents(sid)
					.approvalFetch()
					.fetch();
			} catch {
				// Approval might not exist for drafts
			}

			const template = mapTwilioContentToTemplate(content, approval);

			logger.info({
				event: "content_api.get_template.success",
				details: { sid },
			});
			return template;
		} catch (error) {
			if (error instanceof RestException && error.status === 404) {
				logger.info({
					event: "content_api.get_template.not_found",
					details: { sid },
				});
				return null;
			}

			logger.error({
				event: "content_api.get_template.failed",
				details: { sid },
				error: error instanceof Error ? error.message : "Unknown error",
			});
			throw adaptTwilioError(error, "getTemplate");
		}
	};
}

function createTemplateOperation(
	client: TwilioClient,
): ContentTemplatePort["createTemplate"] {
	return async (input: CreateTemplateInput) => {
		logger.info({
			event: "content_api.create_template.start",
			details: { type: input.type, friendlyName: input.friendlyName },
		});

		try {
			const payload = buildCreateTemplatePayload(input);
			const content = await client.content.v1.contents.create(payload);

			const template = mapTwilioContentToTemplate(content);

			logger.info({
				event: "content_api.create_template.success",
				details: { sid: template.sid, friendlyName: template.friendlyName },
			});

			return template;
		} catch (error) {
			handleCreateTemplateError({
				error,
				friendlyName: input.friendlyName,
			});
		}
	};
}

function createSubmitApprovalOperation(
	client: TwilioClient,
): ContentTemplatePort["submitForApproval"] {
	return async (sid: ContentSid, category: TemplateCategory) => {
		logger.info({
			event: "content_api.submit_approval.start",
			details: { sid, category },
		});

		try {
			// Create the approval request
			const approvalRequest = new ContentApprovalRequest();
			approvalRequest.name = sid; // WhatsApp template name (must match content)
			approvalRequest.category = category;
			await client.content.v1
				.contents(sid)
				.approvalCreate.create(approvalRequest);

			// Fetch updated template with approval status
			const content = await client.content.v1.contents(sid).fetch();
			const approval = await client.content.v1
				.contents(sid)
				.approvalFetch()
				.fetch();

			const template = mapTwilioContentToTemplate(content, approval);

			logger.info({
				event: "content_api.submit_approval.success",
				details: { sid, approvalStatus: template.approvalStatus },
			});

			return template;
		} catch (error) {
			logger.error({
				event: "content_api.submit_approval.failed",
				details: { sid },
				error: error instanceof Error ? error.message : "Unknown error",
			});
			throw adaptTwilioError(error, "submitForApproval");
		}
	};
}

function createDeleteTemplateOperation(
	client: TwilioClient,
): ContentTemplatePort["deleteTemplate"] {
	return async (sid: ContentSid) => {
		logger.info({
			event: "content_api.delete_template.start",
			details: { sid },
		});

		try {
			await client.content.v1.contents(sid).remove();

			logger.info({
				event: "content_api.delete_template.success",
				details: { sid },
			});
		} catch (error) {
			if (error instanceof RestException && error.status === 404) {
				logger.info({
					event: "content_api.delete_template.not_found",
					details: { sid },
				});
				return; // Idempotent - if not found, consider deleted
			}

			logger.error({
				event: "content_api.delete_template.failed",
				details: { sid },
				error: error instanceof Error ? error.message : "Unknown error",
			});
			throw adaptTwilioError(error, "deleteTemplate");
		}
	};
}

function createSendTemplateMessageOperation(
	client: TwilioClient,
): ContentTemplatePort["sendTemplateMessage"] {
	return async (params: SendTemplateMessageParams) => {
		logger.info({
			event: "content_api.send_template.start",
			details: { to: params.to, contentSid: params.contentSid },
		});

		try {
			const messageOptions = buildTemplateMessageOptions(params);
			const message = await client.messages.create(messageOptions);

			logger.info({
				event: "content_api.send_template.success",
				details: { messageSid: message.sid, contentSid: params.contentSid },
			});

			return { messageSid: asMessageSid(message.sid) };
		} catch (error) {
			// Re-throw domain errors without adapting them
			if (isAppError(error)) {
				throw error;
			}
			logger.error({
				event: "content_api.send_template.failed",
				details: { contentSid: params.contentSid },
				error: error instanceof Error ? error.message : "Unknown error",
			});
			throw adaptTwilioError(error, "sendTemplateMessage");
		}
	};
}

/**
 * Creates a Twilio Content API adapter implementing ContentTemplatePort.
 */
export function createContentTemplateAdapter(
	dependencies: CreateContentTemplateAdapterDependencies = {},
): ContentTemplatePort {
	const client = dependencies.client ?? createTwilioClient();

	return {
		listTemplates: createListTemplatesOperation(client),
		getTemplate: createGetTemplateOperation(client),
		createTemplate: createTemplateOperation(client),
		submitForApproval: createSubmitApprovalOperation(client),
		deleteTemplate: createDeleteTemplateOperation(client),
		sendTemplateMessage: createSendTemplateMessageOperation(client),
	};
}

/**
 * Builds the content types object for template creation based on input type.
 */
type TextTemplateInput = Extract<CreateTemplateInput, { type: "text" }>;
type CallToActionTemplateInput = Extract<
	CreateTemplateInput,
	{ type: "call-to-action" }
>;
type QuickReplyTemplateInput = Extract<
	CreateTemplateInput,
	{ type: "quick-reply" }
>;
type ListPickerTemplateInput = Extract<
	CreateTemplateInput,
	{ type: "list-picker" }
>;
type CardTemplateInput = Extract<CreateTemplateInput, { type: "card" }>;
type CarouselTemplateInput = Extract<CreateTemplateInput, { type: "carousel" }>;
type FlowTemplateInput = Extract<CreateTemplateInput, { type: "flow" }>;
type CatalogTemplateInput = Extract<CreateTemplateInput, { type: "catalog" }>;

function buildTextContent(
	input: TextTemplateInput,
	variables: TemplateVariable[],
): Record<string, unknown> {
	return buildTwilioContentTypes({
		contentType: "twilio/text",
		body: input.body,
		variables,
	});
}

function buildCallToActionContent(
	input: CallToActionTemplateInput,
	variables: TemplateVariable[],
): Record<string, unknown> {
	return buildTwilioContentTypes({
		contentType: "twilio/call-to-action",
		body: input.body,
		variables,
		buttons: input.buttons,
	});
}

function buildQuickReplyContent(
	input: QuickReplyTemplateInput,
	variables: TemplateVariable[],
): Record<string, unknown> {
	const quickReplies = assertNonEmpty(
		input.quickReplies,
		"Quick-reply template requires at least one reply option",
	);
	return buildTwilioContentTypes({
		contentType: "twilio/quick-reply",
		body: input.body,
		variables,
		quickReplies,
	});
}

function buildListPickerContent(
	input: ListPickerTemplateInput,
	variables: TemplateVariable[],
): Record<string, unknown> {
	// Domain validation ensures items has 1-10 elements via validateListPickerItemCount
	const listItems = assertNonEmpty(
		input.items,
		"List-picker template requires at least one item",
	);
	return buildTwilioContentTypes({
		contentType: "twilio/list-picker",
		body: input.body,
		variables,
		listItems,
		listPickerButton: input.button,
	});
}

function buildCardContent(
	input: CardTemplateInput,
	variables: TemplateVariable[],
): Record<string, unknown> {
	return buildTwilioContentTypes({
		contentType: "twilio/card",
		body: input.body,
		variables,
		...(input.title && { header: input.title }),
		...(input.media && { media: input.media }),
		...(input.buttons && { buttons: input.buttons }),
	});
}

function buildCarouselContent(
	input: CarouselTemplateInput,
	variables: TemplateVariable[],
): Record<string, unknown> {
	return buildTwilioContentTypes({
		contentType: "twilio/carousel",
		body: input.body,
		variables,
		cards: assertNonEmpty(
			input.cards,
			"Carousel template requires at least one card",
		),
	});
}

function buildFlowContent(
	input: FlowTemplateInput,
	variables: TemplateVariable[],
): Record<string, unknown> {
	return buildTwilioContentTypes({
		contentType: "whatsapp/flows",
		body: input.body,
		variables,
		flow: input.flow,
	});
}

function buildCatalogContent(
	input: CatalogTemplateInput,
	variables: TemplateVariable[],
): Record<string, unknown> {
	return buildTwilioContentTypes({
		contentType: "twilio/catalog",
		body: input.body,
		variables,
		catalogId: input.catalogId,
		...(input.catalogTitle && { catalogTitle: input.catalogTitle }),
		...(input.catalogSubtitle && {
			catalogSubtitle: input.catalogSubtitle,
		}),
		...(input.catalogThumbnailItemId && {
			catalogThumbnailItemId: input.catalogThumbnailItemId,
		}),
		...(input.catalogStaticItems && {
			catalogStaticItems: input.catalogStaticItems,
		}),
		...(input.catalogDynamicItemsPlaceholder && {
			catalogDynamicItemsPlaceholder: input.catalogDynamicItemsPlaceholder,
		}),
	});
}

function buildCreateContentTypes(
	input: CreateTemplateInput,
	variables: TemplateVariable[],
): Record<string, unknown> {
	switch (input.type) {
		case "text":
			return buildTextContent(input, variables);

		case "call-to-action":
			return buildCallToActionContent(input, variables);

		case "quick-reply":
			return buildQuickReplyContent(input, variables);

		case "list-picker":
			return buildListPickerContent(input, variables);

		case "card":
			return buildCardContent(input, variables);

		case "carousel":
			return buildCarouselContent(input, variables);

		case "flow":
			return buildFlowContent(input, variables);

		case "catalog":
			return buildCatalogContent(input, variables);
	}
}
