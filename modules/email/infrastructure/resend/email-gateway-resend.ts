import { type CreateEmailOptions, Resend } from "resend";
import type { EmailStatusRepository } from "@/modules/email/application/ports/email-status-repository";
import type { ResendConfig } from "@/modules/email/config";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { getErrorMessage } from "@/modules/kernel/domain";
import { createLogger } from "@/modules/kernel/observability";
import type {
	EmailGateway,
	SendEmailParams,
	SendEmailResult,
} from "../../application/ports/email-gateway";
import { asEmailId, EmailSendFailedError } from "../../domain";

const logger = createLogger("email.resend");

export interface EmailGatewayResendDependencies {
	emailStatusRepository: EmailStatusRepository;
	clock: Clock;
}

type SendStatus = "sent" | "failed";

async function recordAttempt(params: {
	repository: EmailStatusRepository;
	clock: Clock;
	externalId?: string;
	status: SendStatus;
	metadata?: Record<string, unknown> | undefined;
}): Promise<void> {
	try {
		await params.repository.recordSendAttempt({
			externalId: params.externalId,
			status: params.status,
			metadata: params.metadata,
		});
	} catch (error) {
		logger.error({
			event: "email.resend.status_tracking_write_failed",
			error: getErrorMessage(error),
			exception: error,
			details: {
				status: params.status,
				externalId: params.externalId,
				trackedAt: params.clock.now().toISOString(),
			},
		});
	}
}

function buildMetadata(params: {
	providerReason?: string;
	emailParams: SendEmailParams;
	fromAddress: string;
}): Record<string, unknown> {
	const to = Array.isArray(params.emailParams.to)
		? params.emailParams.to.join(", ")
		: params.emailParams.to;
	return {
		provider: "resend",
		...(params.providerReason ? { reason: params.providerReason } : {}),
		to,
		subject: params.emailParams.subject,
		from: params.fromAddress,
		replyTo: params.emailParams.replyTo,
	};
}

function buildResendParams(
	configFromAddress: string,
	params: SendEmailParams,
): CreateEmailOptions {
	const from = params.from ?? configFromAddress;
	const replyTo =
		params.replyTo === undefined
			? [from]
			: typeof params.replyTo === "string"
				? [from, params.replyTo]
				: Array.from(new Set([from, ...params.replyTo]));
	const to = typeof params.to === "string" ? params.to : [...params.to];
	return {
		from,
		to,
		replyTo,
		subject: params.subject,
		react: params.react,
	};
}

export function createEmailGatewayResend(
	config: ResendConfig,
	dependencies: EmailGatewayResendDependencies,
): EmailGateway {
	const resend = new Resend(config.apiKey);

	return {
		async sendEmail(params: SendEmailParams): Promise<SendEmailResult> {
			const fromAddress = params.from ?? config.fromEmail;
			try {
				const { data, error } = await resend.emails.send(
					buildResendParams(fromAddress, params),
				);

				if (error) {
					await recordAttempt({
						repository: dependencies.emailStatusRepository,
						clock: dependencies.clock,
						status: "failed",
						metadata: buildMetadata({
							emailParams: params,
							fromAddress,
							providerReason: error.message,
						}),
					});
					throw new EmailSendFailedError({
						to: params.to,
						reason: error.message,
					});
				}

				await recordAttempt({
					repository: dependencies.emailStatusRepository,
					clock: dependencies.clock,
					externalId: data.id,
					status: "sent",
					metadata: buildMetadata({
						emailParams: params,
						fromAddress,
					}),
				});
				return { id: asEmailId(data.id) };
			} catch (error) {
				if (error instanceof EmailSendFailedError) {
					throw error;
				}

				await recordAttempt({
					repository: dependencies.emailStatusRepository,
					clock: dependencies.clock,
					status: "failed",
					metadata: buildMetadata({
						emailParams: params,
						fromAddress,
						providerReason: getErrorMessage(error),
					}),
				});
				// biome-ignore lint/nursery/useErrorCause: cause passed in params object which forwards to AppError.cause
				throw new EmailSendFailedError({
					to: params.to,
					reason: getErrorMessage(error),
					cause: error,
				});
			}
		},
	};
}
