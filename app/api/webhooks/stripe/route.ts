import { after } from "next/server";
import {
	createMembershipRepositories,
	getMembershipUseCasesIfConfigured,
	getStripeGateway,
} from "@/app/composition/memberships";
import { getNotificationGateway } from "@/app/composition/notifications";
import {
	bindRequestContext,
	runWithRequestContext,
} from "@/modules/kernel/observability";
import { createStripeWebhookHandler } from "@/modules/memberships/transport/http/stripe-webhook-handler";

export async function POST(request: Request) {
	return await runWithRequestContext(
		{ request, service: "stripe_webhook" },
		async () => {
			const signature = request.headers.get("stripe-signature")?.trim() ?? "";
			if (!signature) {
				return new Response("Invalid signature", { status: 400 });
			}

			const useCases = getMembershipUseCasesIfConfigured();
			if (!useCases) {
				return new Response("Stripe not configured", { status: 503 });
			}

			const stripeGateway = getStripeGateway();
			const repositories = createMembershipRepositories();
			const notificationGateway = getNotificationGateway();

			const handleWebhookRequest = createStripeWebhookHandler({
				stripeGateway,
				stripeEventRepository: repositories.stripeEventRepository,
				useCases,
				notificationGateway,
			});

			const rawBody = await request.text();

			const runInBackground = bindRequestContext();
			return handleWebhookRequest({
				rawBody,
				signature,
				runInBackground,
				defer: after,
			});
		},
	);
}
