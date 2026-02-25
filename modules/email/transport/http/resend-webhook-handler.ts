import { z } from "zod";
import type { EmailStatusRepository } from "@/modules/email/application/ports/email-status-repository";
import { EMAIL_STATUSES, type EmailStatus } from "@/modules/email/domain";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import {
	createSvixWebhookVerifier,
	type ResendWebhookVerifier,
	verifySvixSignature,
} from "./resend-webhook-svix-validation";

export type { ResendWebhookVerifier } from "./resend-webhook-svix-validation";

const emailStatusSchema = z.enum(EMAIL_STATUSES);
const resendWebhookEventSchema = z
	.object({
		type: z.string().min(1),
		data: z.record(z.string(), z.unknown()),
	})
	.passthrough();

const resendWebhookDataSchema = z
	.object({
		email_id: z.string().min(1).optional(),
		id: z.string().min(1).optional(),
	})
	.passthrough();

const WEBHOOK_TYPE_PREFIX = "email.";

export interface ResendWebhookHandlerDependencies {
	emailStatusRepository: EmailStatusRepository;
	webhookSecret?: string | undefined;
	verifier?: ResendWebhookVerifier;
	logger?: Logger;
}

export interface ResendWebhookHandlerParams {
	rawBody: string;
	headers: Headers;
}

function mapWebhookTypeToStatus(type: string): EmailStatus | undefined {
	if (!type.startsWith(WEBHOOK_TYPE_PREFIX)) {
		return;
	}

	const rawStatus = type.slice(WEBHOOK_TYPE_PREFIX.length);
	const statusResult = emailStatusSchema.safeParse(rawStatus);
	if (!statusResult.success) {
		return;
	}

	return statusResult.data;
}

function extractExternalId(data: Record<string, unknown>): string | undefined {
	const parsed = resendWebhookDataSchema.safeParse(data);
	if (!parsed.success) {
		return;
	}

	return parsed.data.email_id ?? parsed.data.id;
}

interface ParsedWebhookEvent {
	externalId: string;
	metadata: Record<string, unknown>;
	status: EmailStatus;
	type: string;
}

function getWebhookVerifier(
	dependencies: ResendWebhookHandlerDependencies,
	logger: Logger,
): ResendWebhookVerifier | Response {
	if (!dependencies.webhookSecret) {
		logger.error({
			event: "email.resend_webhook.misconfigured",
			details: { reason: "RESEND_WEBHOOK_SECRET is missing" },
		});
		return new Response("Webhook misconfigured", { status: 503 });
	}

	return (
		dependencies.verifier ??
		createSvixWebhookVerifier(dependencies.webhookSecret)
	);
}

function parseWebhookEvent(
	verifiedPayload: unknown,
	logger: Logger,
): ParsedWebhookEvent | Response {
	const eventResult = resendWebhookEventSchema.safeParse(verifiedPayload);
	if (!eventResult.success) {
		logger.warn({
			event: "email.resend_webhook.invalid_payload",
			error: eventResult.error.message,
		});
		return new Response("Invalid payload", { status: 400 });
	}

	const status = mapWebhookTypeToStatus(eventResult.data.type);
	if (!status) {
		logger.info({
			event: "email.resend_webhook.ignored_event_type",
			details: { type: eventResult.data.type },
		});
		return new Response("OK", { status: 200 });
	}

	const externalId = extractExternalId(eventResult.data.data);
	if (!externalId) {
		logger.warn({
			event: "email.resend_webhook.external_id_missing",
			details: { type: eventResult.data.type },
		});
		return new Response("Invalid payload", { status: 400 });
	}

	return {
		externalId,
		status,
		metadata: eventResult.data.data,
		type: eventResult.data.type,
	};
}

async function persistWebhookEvent(params: {
	repository: EmailStatusRepository;
	event: ParsedWebhookEvent;
	logger: Logger;
}): Promise<Response | undefined> {
	try {
		await params.repository.upsertStatusByExternalId({
			externalId: params.event.externalId,
			status: params.event.status,
			metadata: params.event.metadata,
		});
		params.logger.info({
			event: "email.resend_webhook.event_persisted",
			details: {
				externalId: params.event.externalId,
				status: params.event.status,
				type: params.event.type,
			},
		});
		return;
	} catch (error) {
		params.logger.error({
			event: "email.resend_webhook.persist_failed",
			error: error instanceof Error ? error.message : String(error),
			details: {
				externalId: params.event.externalId,
				status: params.event.status,
			},
		});
		return new Response("Service Unavailable", { status: 503 });
	}
}

export function createResendWebhookHandler(
	dependencies: ResendWebhookHandlerDependencies,
) {
	const logger = dependencies.logger ?? createLogger("email.resend_webhook");

	return async function handleResendWebhook(
		params: ResendWebhookHandlerParams,
	): Promise<Response> {
		// Two-phase validation invariant:
		// 1) pre-body gates (headers/config) should run before body reads (route layer)
		// 2) once raw body exists, verify signature before payload parsing/business logic
		const verifierOrResponse = getWebhookVerifier(dependencies, logger);
		if (verifierOrResponse instanceof Response) {
			return verifierOrResponse;
		}

		const verifiedPayloadOrResponse = verifySvixSignature({
			rawBody: params.rawBody,
			headers: params.headers,
			verifier: verifierOrResponse,
			logger,
		});

		if (verifiedPayloadOrResponse instanceof Response) {
			return verifiedPayloadOrResponse;
		}

		const parsedWebhookEventOrResponse = parseWebhookEvent(
			verifiedPayloadOrResponse,
			logger,
		);

		if (parsedWebhookEventOrResponse instanceof Response) {
			return parsedWebhookEventOrResponse;
		}

		const persistResponse = await persistWebhookEvent({
			repository: dependencies.emailStatusRepository,
			event: parsedWebhookEventOrResponse,
			logger,
		});
		if (persistResponse) {
			return persistResponse;
		}

		return new Response("OK", { status: 200 });
	};
}
