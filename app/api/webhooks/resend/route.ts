import { getResendWebhookHandler } from "@/app/composition/email";
import { getResendWebhookSecret } from "@/modules/email/config";
import { runWithRequestContext } from "@/modules/kernel/observability";

export async function POST(request: Request): Promise<Response> {
	return await runWithRequestContext(
		{ request, service: "resend_webhook" },
		async () => {
			const svixId = request.headers.get("svix-id");
			const svixTimestamp = request.headers.get("svix-timestamp");
			const svixSignature = request.headers.get("svix-signature");
			if (!(svixId && svixTimestamp && svixSignature)) {
				return new Response("Invalid signature", { status: 401 });
			}

			const webhookSecret = getResendWebhookSecret();
			if (!webhookSecret) {
				return new Response("Webhook misconfigured", { status: 503 });
			}

			// Pre-body gate (headers + config) completed; read body only for
			// cryptographic verification in the handler.
			const handleResendWebhook = getResendWebhookHandler();
			const rawBody = await request.text();
			return await handleResendWebhook({ rawBody, headers: request.headers });
		},
	);
}
