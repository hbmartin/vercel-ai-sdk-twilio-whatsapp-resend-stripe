import { getStatusCallbackHandler } from "@/app/composition/whatsapp";
import { runWithRequestContext } from "@/modules/kernel/observability";

export function POST(request: Request) {
	return runWithRequestContext(
		{ request, service: "whatsapp-status" },
		async () => {
			const handleStatusCallback = getStatusCallbackHandler();
			const result = await handleStatusCallback({
				request,
				requestUrl: request.url,
			});

			// Handler returns Response for validation failures (403 for signature, 400 for payload)
			if (result instanceof Response) {
				return result;
			}

			// Twilio expects 200 OK with no content
			return new Response(null, { status: 200 });
		},
	);
}
