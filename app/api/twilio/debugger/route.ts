import { getDebuggerCallbackHandler } from "@/app/composition/whatsapp";
import { runWithRequestContext } from "@/modules/kernel/observability";

export function POST(request: Request) {
	return runWithRequestContext(
		{ request, service: "twilio-debugger" },
		async () => {
			const handleDebuggerCallback = getDebuggerCallbackHandler();
			const result = await handleDebuggerCallback({
				request,
				requestUrl: request.url,
			});

			if (result instanceof Response) {
				return result;
			}

			return new Response(null, { status: 200 });
		},
	);
}
