import { Webhook } from "svix";
import type { Logger } from "@/modules/kernel/observability";

export interface SvixHeaders {
	"svix-id": string;
	"svix-signature": string;
	"svix-timestamp": string;
}

export interface ResendWebhookVerifier {
	verify(payload: string, headers: SvixHeaders): unknown;
}

interface VerifySvixSignatureParams {
	rawBody: string;
	headers: Headers;
	verifier: ResendWebhookVerifier;
	logger: Logger;
}

export function createSvixWebhookVerifier(
	secret: string,
): ResendWebhookVerifier {
	const webhook = new Webhook(secret);

	return {
		verify(payload: string, headers: SvixHeaders): unknown {
			return webhook.verify(payload, headers);
		},
	};
}

export function readSvixHeaders(headers: Headers): SvixHeaders | undefined {
	const svixId = headers.get("svix-id");
	const svixTimestamp = headers.get("svix-timestamp");
	const svixSignature = headers.get("svix-signature");

	if (!(svixId && svixTimestamp && svixSignature)) {
		return;
	}

	return {
		"svix-id": svixId,
		"svix-signature": svixSignature,
		"svix-timestamp": svixTimestamp,
	};
}

export function verifySvixSignature(
	params: VerifySvixSignatureParams,
): unknown | Response {
	const svixHeaders = readSvixHeaders(params.headers);
	if (!svixHeaders) {
		params.logger.warn({
			event: "email.resend_webhook.signature_headers_missing",
		});
		return new Response("Invalid signature", { status: 401 });
	}

	try {
		const verifiedPayload = params.verifier.verify(params.rawBody, svixHeaders);
		params.logger.info({
			event: "email.resend_webhook.signature_verification_success",
		});
		return verifiedPayload;
	} catch (error) {
		params.logger.warn({
			event: "email.resend_webhook.signature_verification_failed",
			error: error instanceof Error ? error.message : String(error),
		});
		return new Response("Invalid signature", { status: 401 });
	}
}
