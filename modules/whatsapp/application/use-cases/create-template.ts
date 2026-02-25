/**
 * Create Template Use Case
 *
 * Creates a new template with validation.
 * Returns warnings if any exist but validation passes.
 * Optionally submits for approval immediately after creation.
 */

import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import { createLogger } from "@/modules/kernel/observability";
import type {
	CreateTemplateInput,
	Template,
	TemplateVariable,
	ValidationIssue,
	ValidationResult,
} from "../../domain";
import {
	extractVariables,
	TemplateValidationError,
	validateCallToActionTemplate,
	validateCardTemplate,
	validateCarouselTemplate,
	validateCatalogTemplate,
	validateFlowTemplate,
	validateListPickerTemplate,
	validateQuickReplyTemplate,
	validateTextTemplate,
} from "../../domain";
import {
	type TemplateListCacheParams,
	templateListCachePolicy,
} from "../cache/template-list-cache-policy";
import type { ContentTemplatePort } from "../ports/content-template-port";

const logger = createLogger("template.create");

export namespace CreateTemplate {
	export interface Params {
		input: CreateTemplateInput;
		/** If true, proceed despite warnings */
		acknowledgeWarnings?: boolean;
		/** If true, automatically submit for WhatsApp approval after creation */
		autoSubmitApproval?: boolean;
		/** Reserved for future multi-tenant support */
		accountId?: string;
	}

	export interface Dependencies {
		templatePort: ContentTemplatePort;
		cacheGateway: CacheGateway;
	}

	export interface Result {
		template: Template;
		warnings: ValidationIssue[];
		/** True if template was auto-submitted for approval */
		submittedForApproval: boolean;
		/** Error message if auto-submit failed (template was still created) */
		autoSubmitError?: string | undefined;
	}
}

function logTemplateCreateStart(params: {
	input: CreateTemplateInput;
	autoSubmitApproval: boolean;
}): void {
	logger.info({
		event: "template.create.start",
		details: {
			friendlyName: params.input.friendlyName,
			type: params.input.type,
			category: params.input.category,
			language: params.input.language,
			autoSubmitApproval: params.autoSubmitApproval,
		},
	});
}

function getTemplateVariables(params: {
	input: CreateTemplateInput;
}): TemplateVariable[] {
	return params.input.variables ?? extractVariables(params.input.body);
}

function ensureTemplateValidation(params: {
	input: CreateTemplateInput;
	variables: TemplateVariable[];
	acknowledgeWarnings: boolean;
}): ValidationResult {
	const validationResult = validateTemplate(params.input, params.variables);

	if (!validationResult.valid) {
		logger.warn({
			event: "template.create.validation_failed",
			details: {
				friendlyName: params.input.friendlyName,
				errorCount: validationResult.errors.length,
				errors: validationResult.errors.map((e) => e.message),
			},
		});
		throw new TemplateValidationError(validationResult.errors);
	}

	if (validationResult.warnings.length > 0 && !params.acknowledgeWarnings) {
		logger.info({
			event: "template.create.warnings_not_acknowledged",
			details: {
				friendlyName: params.input.friendlyName,
				warningCount: validationResult.warnings.length,
				warnings: validationResult.warnings.map((w) => w.message),
			},
		});
		throw new TemplateValidationError(validationResult.warnings);
	}

	return validationResult;
}

function logTemplateCreateSuccess(params: {
	template: Template;
	variables: TemplateVariable[];
}): void {
	logger.info({
		event: "template.create.success",
		details: {
			sid: params.template.sid,
			friendlyName: params.template.friendlyName,
			contentType: params.template.contentType,
			variableCount: params.variables.length,
		},
	});
}

async function submitTemplateForApprovalIfRequested(params: {
	templatePort: ContentTemplatePort;
	template: Template;
	category: CreateTemplateInput["category"];
	autoSubmitApproval: boolean;
}): Promise<{
	template: Template;
	submittedForApproval: boolean;
	autoSubmitError?: string | undefined;
}> {
	if (!params.autoSubmitApproval) {
		return { template: params.template, submittedForApproval: false };
	}

	logger.info({
		event: "template.create.auto_submit_start",
		details: {
			sid: params.template.sid,
			category: params.category,
		},
	});

	try {
		const template = await params.templatePort.submitForApproval(
			params.template.sid,
			params.category,
		);

		logger.info({
			event: "template.create.auto_submit_success",
			details: {
				sid: template.sid,
				approvalStatus: template.approvalStatus,
			},
		});

		return { template, submittedForApproval: true };
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);

		// TODO: Queue template auto-submit retry for later processing.
		logger.error({
			event: "template.create.auto_submit_failed",
			error: errorMessage,
			exception: error,
			details: {
				sid: params.template.sid,
				category: params.category,
			},
		});

		return {
			template: params.template,
			submittedForApproval: false,
			autoSubmitError: `AUTO_SUBMIT_FAILED: ${errorMessage}`,
		};
	}
}

async function invalidateTemplateListCache(params: {
	cacheGateway: CacheGateway;
	accountId?: string | undefined;
}): Promise<void> {
	const cacheParams: TemplateListCacheParams = params.accountId
		? { accountId: params.accountId }
		: {};
	await params.cacheGateway.delete(templateListCachePolicy, cacheParams);
}

/**
 * Creates a create template use case.
 */
export function createCreateTemplate(
	dependencies: CreateTemplate.Dependencies,
) {
	const { templatePort, cacheGateway } = dependencies;

	return async function createTemplate(
		params: CreateTemplate.Params,
	): Promise<CreateTemplate.Result> {
		const {
			input,
			acknowledgeWarnings = false,
			autoSubmitApproval = false,
		} = params;

		logTemplateCreateStart({ input, autoSubmitApproval });

		const variables = getTemplateVariables({ input });

		const validationResult = ensureTemplateValidation({
			input,
			variables,
			acknowledgeWarnings,
		});

		let template = await templatePort.createTemplate({
			...input,
			variables,
		});

		logTemplateCreateSuccess({ template, variables });

		const approvalResult = await submitTemplateForApprovalIfRequested({
			templatePort,
			template,
			category: input.category,
			autoSubmitApproval,
		});
		template = approvalResult.template;

		await invalidateTemplateListCache({
			cacheGateway,
			accountId: params.accountId,
		});

		return {
			template,
			warnings: validationResult.warnings,
			submittedForApproval: approvalResult.submittedForApproval,
			autoSubmitError: approvalResult.autoSubmitError,
		};
	};
}

/**
 * Handler type for template validation per template type.
 */
type TemplateValidationHandler<K extends CreateTemplateInput["type"]> = (
	input: Extract<CreateTemplateInput, { type: K }>,
	variables: TemplateVariable[],
) => ValidationResult;

/**
 * Type-safe map of handlers for each template type.
 * Adding a new template type requires adding a handler here (compile-time enforced).
 */
type TemplateValidationHandlerMap = {
	[K in CreateTemplateInput["type"]]: TemplateValidationHandler<K>;
};

const templateValidationHandlers: TemplateValidationHandlerMap = {
	text: (input, variables) =>
		validateTextTemplate({
			friendlyName: input.friendlyName,
			body: input.body,
			variables,
		}),
	"call-to-action": (input, variables) =>
		validateCallToActionTemplate({
			friendlyName: input.friendlyName,
			body: input.body,
			variables,
			buttonCount: input.buttons.length,
		}),
	"quick-reply": (input, variables) =>
		validateQuickReplyTemplate({
			friendlyName: input.friendlyName,
			body: input.body,
			variables,
			quickReplies: input.quickReplies,
		}),
	"list-picker": (input, variables) =>
		validateListPickerTemplate({
			friendlyName: input.friendlyName,
			body: input.body,
			variables,
			button: input.button,
			itemCount: input.items.length,
		}),
	card: (input, variables) =>
		validateCardTemplate({
			friendlyName: input.friendlyName,
			body: input.body,
			variables,
			buttonCount: input.buttons?.length ?? 0,
		}),
	carousel: (input, variables) =>
		validateCarouselTemplate({
			friendlyName: input.friendlyName,
			body: input.body,
			variables,
			cardCount: input.cards.length,
		}),
	flow: (input, variables) =>
		validateFlowTemplate({
			friendlyName: input.friendlyName,
			body: input.body,
			variables,
			flow: input.flow,
		}),
	catalog: (input, variables) =>
		validateCatalogTemplate({
			friendlyName: input.friendlyName,
			body: input.body,
			variables,
			catalogId: input.catalogId,
		}),
};

/**
 * Validates a template based on its type.
 */
function validateTemplate(
	input: CreateTemplateInput,
	variables: TemplateVariable[],
): ValidationResult {
	const handler = templateValidationHandlers[input.type];
	// Type assertion needed because TypeScript can't infer the correlation
	// between input.type and the handler's expected input type. This is safe
	// because the handler map is exhaustive over all template types.
	return handler(input as never, variables);
}
