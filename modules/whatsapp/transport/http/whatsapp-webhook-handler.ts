/** biome-ignore-all lint/suspicious/useAwait: tracing */
import { context, trace } from "@opentelemetry/api";
import type { Clock } from "@/modules/kernel";
import { getRequestContext } from "@/modules/kernel/observability";
import {
	createTextUtf8Response,
	TEXT_PLAIN_UTF8_CONTENT_TYPE,
	TEXT_XML_UTF8_CONTENT_TYPE,
} from "@/modules/kernel/transport/http-response";
import type { TwilioConfig } from "@/modules/whatsapp/config";
import type { WhatsAppLogger } from "../../application/ports/whatsapp-logger";
import type { WhatsAppWebhookSignatureValidator } from "../../application/ports/whatsapp-webhook-validator";
import type { InboundMessage } from "../../domain";
import type { WhatsAppUseCases } from "../../factory";
import {
	validateTwilioPayload as asInboxMessageFromTwilioPayload,
	parseRawParams,
} from "./twilio-webhook";
import {
	type SignatureValidationResult,
	stripFragment,
	validateTwilioWebhookSignature,
} from "./validate-webhook-signature";

const tracer = trace.getTracer("whatsapp-webhook");

const TWIML_EMPTY_RESPONSE = "<Response></Response>";

function createTwimlResponse(): Response {
	return createTextUtf8Response({
		body: TWIML_EMPTY_RESPONSE,
		status: 200,
		contentType: TEXT_XML_UTF8_CONTENT_TYPE,
	});
}

function getRequestLatencyMs(clock: Clock): number | undefined {
	const ctx = getRequestContext();
	if (!ctx?.startTime) {
		return;
	}
	const elapsedMs = clock.now().getTime() - ctx.startTime;
	return Number.isFinite(elapsedMs) && elapsedMs >= 0 ? elapsedMs : undefined;
}

type ValidationResult<T> =
	| { success: true; data: T }
	| { success: false; response: Response };

type UseCasesResult =
	| { success: true; whatsappUseCases: WhatsAppUseCases }
	| { success: false; response: Response };

interface PendingLogContext {
	payload: InboundMessage;
	requestUrl: string;
	webhookUrl: string;
	runInBackground: <T>(fn: () => T) => T;
	whatsappUseCases: WhatsAppUseCases;
	logger: WhatsAppLogger;
	defer: (fn: () => void) => void;
}

interface CreatePendingLogParams {
	payload: InboundMessage;
	webhookUrl: string;
	requestUrl: string;
	whatsappUseCases: WhatsAppUseCases;
	runInBackground: <T>(fn: () => T) => T;
	logger: WhatsAppLogger;
	defer: (fn: () => void) => void;
}

export interface WhatsAppWebhookHandlerDependencies {
	createUseCases: () => WhatsAppUseCases;
	signatureValidator: WhatsAppWebhookSignatureValidator;
	logger: WhatsAppLogger;
	getTwilioConfig: () => TwilioConfig;
	clock: Clock;
}

export interface WhatsAppWebhookHandlerParams {
	request: Request;
	runInBackground: <T>(fn: () => T) => T;
	defer: (fn: () => void) => void;
}

function createWhatsAppUseCasesResult(
	dependencies: WhatsAppWebhookHandlerDependencies,
	requestUrl: string,
): UseCasesResult {
	try {
		return {
			success: true,
			whatsappUseCases: dependencies.createUseCases(),
		};
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);
		dependencies.logger.log("error", {
			event: "whatsapp.inbound.config_error",
			direction: "inbound",
			requestUrl,
			error: errorMessage,
		});
		return {
			success: false,
			response: createTextUtf8Response({
				body: "Server misconfigured",
				status: 500,
				contentType: TEXT_PLAIN_UTF8_CONTENT_TYPE,
			}),
		};
	}
}

function getWebhookUrl(
	requestUrl: string,
	rawParams: Record<string, string>,
	dependencies: WhatsAppWebhookHandlerDependencies,
): ValidationResult<string> {
	const messageSid = rawParams["MessageSid"];
	const waId = rawParams["WaId"];

	try {
		const twilioConfig = dependencies.getTwilioConfig();

		if (
			stripFragment(twilioConfig.whatsappWebhookUrl) !==
			stripFragment(requestUrl)
		) {
			dependencies.logger.log("warn", {
				event: "whatsapp.inbound.webhook_url_mismatch",
				direction: "inbound",
				messageSid,
				waId,
				details: {
					configuredUrl: twilioConfig.whatsappWebhookUrl,
					requestUrl,
				},
			});
		}
		return { success: true, data: twilioConfig.whatsappWebhookUrl };
	} catch (configError) {
		const errorMessage =
			configError instanceof Error ? configError.message : String(configError);
		dependencies.logger.log("error", {
			event: "whatsapp.inbound.config_error",
			direction: "inbound",
			messageSid,
			waId,
			error: errorMessage,
		});
		return {
			success: false,
			response: createTextUtf8Response({
				body: "Server misconfigured",
				status: 500,
				contentType: TEXT_PLAIN_UTF8_CONTENT_TYPE,
			}),
		};
	}
}

function handleZodValidation(params: {
	rawParams: Record<string, string>;
	rawBody: string;
	requestUrl: string;
	whatsappUseCases: WhatsAppUseCases;
	logger: WhatsAppLogger;
	runInBackground: <T>(fn: () => T) => T;
	defer: (fn: () => void) => void;
}): ValidationResult<InboundMessage> {
	const messageSid = params.rawParams["MessageSid"];
	const waId = params.rawParams["WaId"];

	const validated = asInboxMessageFromTwilioPayload(params.rawParams);

	if (!validated.success) {
		params.logger.log("warn", {
			event: "whatsapp.inbound.validation_failed",
			direction: "inbound",
			messageSid,
			waId,
			details: {
				issues: validated.issues,
				error: validated.error,
			},
		});

		params.defer(() =>
			params.runInBackground(async () => {
				try {
					await params.whatsappUseCases.saveWebhookLog({
						status: "invalid_payload",
						direction: "inbound",
						payload: {
							issues: validated.issues,
							error: validated.error,
							rawParams: params.rawParams,
							requestUrl: params.requestUrl,
						},
					});
				} catch (error) {
					params.logger.log("error", {
						event: "whatsapp.webhook_log_failed",
						direction: "inbound",
						messageSid,
						waId,
						error: error instanceof Error ? error.message : String(error),
					});
				}
			}),
		);

		return {
			success: false,
			response: createTextUtf8Response({
				body: "Invalid payload",
				status: 400,
				contentType: TEXT_PLAIN_UTF8_CONTENT_TYPE,
			}),
		};
	}

	params.logger.log("info", {
		event: "whatsapp.inbound.validated",
		direction: "inbound",
		messageSid: validated.inboundMessage.messageSid,
		waId: validated.inboundMessage.waId,
		requestUrl: params.requestUrl,
		details: {
			contentLength: params.rawBody.length,
		},
	});

	return { success: true, data: validated.inboundMessage };
}

function validateInboundMissingSignature(params: {
	signature: string | null;
	webhookUrl: string;
	requestUrl: string;
	dependencies: WhatsAppWebhookHandlerDependencies;
}): SignatureValidationResult {
	if (params.signature) {
		return { success: true };
	}

	return validateTwilioWebhookSignature({
		signature: params.signature,
		url: params.webhookUrl,
		params: {},
		eventPrefix: "inbound",
		direction: "inbound",
		logger: params.dependencies.logger,
		signatureValidator: params.dependencies.signatureValidator,
		requestUrl: params.requestUrl,
	});
}

function logInboundRequest(params: {
	rawParams: Record<string, string>;
	rawBody: string;
	requestUrl: string;
	logger: WhatsAppLogger;
}): void {
	params.logger.log("info", {
		event: "whatsapp.inbound.received",
		direction: "inbound",
		messageSid: params.rawParams["MessageSid"],
		waId: params.rawParams["WaId"],
		requestUrl: params.requestUrl,
		details: {
			contentLength: params.rawBody.length,
		},
	});
}

async function parseInboundRequest(params: {
	request: Request;
	runInBackground: <T>(fn: () => T) => T;
	defer: (fn: () => void) => void;
	whatsappUseCases: WhatsAppUseCases;
	dependencies: WhatsAppWebhookHandlerDependencies;
}): Promise<ValidationResult<{ payload: InboundMessage; webhookUrl: string }>> {
	const { request, runInBackground, defer, whatsappUseCases, dependencies } =
		params;
	const requestUrl = request.url;
	const signature = request.headers.get("x-twilio-signature");

	// Pre-body gate: resolve config and required signature before reading body.
	const webhookResult = getWebhookUrl(requestUrl, {}, dependencies);
	if (!webhookResult.success) {
		return webhookResult;
	}
	const webhookUrl = webhookResult.data;

	const missingSignatureResult = validateInboundMissingSignature({
		signature,
		webhookUrl,
		requestUrl,
		dependencies,
	});
	if (!missingSignatureResult.success) {
		return missingSignatureResult;
	}

	const rawBodyResult = await readRawBody(request);
	if (!rawBodyResult.success) {
		dependencies.logger.log("warn", {
			event: "whatsapp.inbound.missing_payload",
			direction: "inbound",
			requestUrl,
		});
		return rawBodyResult;
	}

	const rawParams = parseRawParams(rawBodyResult.rawBody);

	// Cryptographic gate: verify signature immediately after minimal raw parsing,
	// before payload validation and webhook processing.
	const signatureResult = validateTwilioWebhookSignature({
		signature,
		url: webhookUrl,
		params: rawParams,
		eventPrefix: "inbound",
		direction: "inbound",
		correlationIds: {
			messageSid: rawParams["MessageSid"],
			waId: rawParams["WaId"],
		},
		logger: dependencies.logger,
		signatureValidator: dependencies.signatureValidator,
		requestUrl,
	});
	if (!signatureResult.success) {
		return signatureResult;
	}

	logInboundRequest({
		rawParams,
		rawBody: rawBodyResult.rawBody,
		requestUrl,
		logger: dependencies.logger,
	});

	const zodResult = handleZodValidation({
		rawParams,
		rawBody: rawBodyResult.rawBody,
		requestUrl,
		whatsappUseCases,
		logger: dependencies.logger,
		runInBackground,
		defer,
	});
	if (!zodResult.success) {
		return zodResult;
	}

	return {
		success: true,
		data: { payload: zodResult.data, webhookUrl },
	};
}

function handlePendingLogOutcome(
	outcome: "created" | "duplicate" | "error",
	ctx: PendingLogContext,
): Response | null {
	if (outcome === "duplicate") {
		ctx.logger.log("info", {
			event: "whatsapp.inbound.duplicate_skipped",
			direction: "inbound",
			messageSid: ctx.payload.messageSid,
			waId: ctx.payload.waId,
		});
		return createTwimlResponse();
	}

	if (outcome === "error") {
		ctx.logger.log("error", {
			event: "whatsapp.inbound.pending_log_failed",
			direction: "inbound",
			messageSid: ctx.payload.messageSid,
			waId: ctx.payload.waId,
			requestUrl: ctx.requestUrl,
		});
		ctx.defer(() =>
			ctx.runInBackground(async () => {
				try {
					await ctx.whatsappUseCases.saveWebhookLog({
						status: "pending_log_failed",
						direction: "inbound",
						messageSid: ctx.payload.messageSid,
						error: "createPendingLog returned outcome=error",
						payload: { requestUrl: ctx.requestUrl, webhookUrl: ctx.webhookUrl },
					});
				} catch (error) {
					ctx.logger.log("error", {
						event: "whatsapp.webhook_log_failed",
						direction: "inbound",
						messageSid: ctx.payload.messageSid,
						error: error instanceof Error ? error.message : String(error),
					});
				}
			}),
		);
		return createTwimlResponse();
	}

	return null;
}

async function createPendingLogResponse(
	params: CreatePendingLogParams,
): Promise<Response | null> {
	let outcome: "created" | "duplicate" | "error";

	try {
		const pendingLog = await params.whatsappUseCases.createPendingWebhookLog({
			requestUrl: params.requestUrl,
			payload: params.payload,
		});
		outcome = pendingLog.outcome;
	} catch (error) {
		params.logger.log("error", {
			event: "whatsapp.inbound.pending_log_exception",
			direction: "inbound",
			messageSid: params.payload.messageSid,
			waId: params.payload.waId,
			requestUrl: params.requestUrl,
			error: error instanceof Error ? error.message : String(error),
		});
		outcome = "error";
	}

	return handlePendingLogOutcome(outcome, {
		payload: params.payload,
		requestUrl: params.requestUrl,
		webhookUrl: params.webhookUrl,
		runInBackground: params.runInBackground,
		whatsappUseCases: params.whatsappUseCases,
		logger: params.logger,
		defer: params.defer,
	});
}

type RawBodyResult =
	| { success: true; rawBody: string }
	| { success: false; response: Response };

async function readRawBody(request: Request): Promise<RawBodyResult> {
	const rawBody = await request.text();
	if (!rawBody) {
		return {
			success: false,
			response: createTextUtf8Response({
				body: "Missing payload",
				status: 400,
				contentType: TEXT_PLAIN_UTF8_CONTENT_TYPE,
			}),
		};
	}
	return { success: true, rawBody };
}

function queueWebhookProcessing(params: {
	payload: InboundMessage;
	webhookUrl: string;
	whatsappUseCases: WhatsAppUseCases;
	runInBackground: <T>(fn: () => T) => T;
	logger: WhatsAppLogger;
	clock: Clock;
	defer: (fn: () => void) => void;
}): void {
	const latencyMs = getRequestLatencyMs(params.clock);

	params.logger.log("info", {
		event: "whatsapp.processing.queued",
		direction: "internal",
		messageSid: params.payload.messageSid,
		waId: params.payload.waId,
		details: latencyMs === undefined ? undefined : { latencyMs },
	});

	tracer.startActiveSpan("whatsapp.webhook.pre_after", (span) => {
		span.setAttribute("whatsapp.event", "whatsapp.webhook.pre_after");
		span.setAttribute("whatsapp.direction", "internal");
		span.setAttribute("whatsapp.message_sid", params.payload.messageSid);
		if (params.payload.waId) {
			span.setAttribute("whatsapp.wa_id", params.payload.waId);
		}
		span.setAttribute("whatsapp.request_url", params.webhookUrl);
		span.end();
	});

	const traceContext = context.active();

	params.defer(() =>
		params.runInBackground(async () => {
			try {
				await context.with(traceContext, () =>
					params.whatsappUseCases.handleWhatsAppWebhook({
						payload: params.payload,
						requestUrl: params.webhookUrl,
					}),
				);
			} catch (error) {
				params.logger.log("error", {
					event: "whatsapp.webhook_processing_failed",
					direction: "inbound",
					messageSid: params.payload.messageSid,
					waId: params.payload.waId,
					error: error instanceof Error ? error.message : String(error),
				});
			}
		}),
	);
}

export function createWhatsAppWebhookHandler(
	dependencies: WhatsAppWebhookHandlerDependencies,
) {
	return async function handleWhatsAppRequest(
		params: WhatsAppWebhookHandlerParams,
	): Promise<Response> {
		const { request, runInBackground, defer } = params;
		const requestUrl = request.url;

		const useCasesResult = createWhatsAppUseCasesResult(
			dependencies,
			requestUrl,
		);
		if (!useCasesResult.success) {
			return useCasesResult.response;
		}
		const { whatsappUseCases } = useCasesResult;

		const inboundResult = await parseInboundRequest({
			request,
			runInBackground,
			defer,
			whatsappUseCases,
			dependencies,
		});
		if (!inboundResult.success) {
			return inboundResult.response;
		}

		const { payload, webhookUrl } = inboundResult.data;

		const pendingLogResponse = await createPendingLogResponse({
			payload,
			webhookUrl,
			requestUrl,
			whatsappUseCases,
			runInBackground,
			logger: dependencies.logger,
			defer,
		});
		if (pendingLogResponse) {
			return pendingLogResponse;
		}

		queueWebhookProcessing({
			payload,
			webhookUrl,
			whatsappUseCases,
			runInBackground,
			logger: dependencies.logger,
			clock: dependencies.clock,
			defer,
		});

		return createTwimlResponse();
	};
}
