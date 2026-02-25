import { after } from "next/server";
import { getWhatsAppWebhookHandler } from "@/app/composition/whatsapp";
import {
	bindRequestContext,
	runWithRequestContext,
} from "@/modules/kernel/observability";

export function POST(request: Request) {
	return runWithRequestContext({ request, service: "whatsapp" }, () => {
		const handleWebhookRequest = getWhatsAppWebhookHandler();
		const runInBackground = bindRequestContext();
		return handleWebhookRequest({ request, runInBackground, defer: after });
	});
}
