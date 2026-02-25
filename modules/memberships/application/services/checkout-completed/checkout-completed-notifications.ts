import { brandName } from "@/modules/branding";
import { WelcomeEmailTemplate } from "@/modules/email";
import { getAttemptsFromError } from "@/modules/kernel/application/retry";
import type { E164PhoneNumber } from "@/modules/kernel/domain";
import type {
	CheckoutContext,
	TransactionResult,
} from "./checkout-completed-types";

type CompletedTransactionResult = Extract<
	TransactionResult,
	{ status: "completed" }
>;

async function sendWelcomeEmail(params: {
	ctx: CheckoutContext;
	result: CompletedTransactionResult;
}): Promise<void> {
	if (!params.ctx.sendCheckoutReceipt) {
		params.ctx.logger.info({
			event: "memberships.process_checkout.welcome_email_skipped",
			details: {
				reason: "send_checkout_receipt_disabled",
				email: params.result.email,
				tierId: params.result.tierId,
			},
		});
		return;
	}

	const tier = await params.ctx.getTierById(params.result.tierId);
	if (!tier) {
		params.ctx.logger.error({
			event: "memberships.process_checkout.welcome_email_skipped",
			details: {
				reason: "tier_not_found",
				tierId: params.result.tierId,
				email: params.result.email,
			},
		});
		return;
	}

	const whatsappUrl = params.ctx.whatsappRedirectUrl;

	await params.ctx.emailGateway.sendEmail({
		to: params.result.email,
		subject: `Welcome to ${tier.name}`,
		react: WelcomeEmailTemplate({
			recipientName: params.result.name,
			tierName: tier.name,
			brandImageUrl: params.ctx.brandImageUrl,
			brandHomepageUrl: params.ctx.brandHomepageUrl,
			brandName,
			whatsappQrCodeUrl: params.ctx.whatsappQrCodeUrl ?? undefined,
			whatsappUrl,
		}),
	});

	params.ctx.logger.info({
		event: "memberships.process_checkout.welcome_email_sent",
		details: {
			email: params.result.email,
			tierId: params.result.tierId,
		},
	});
}

async function sendWhatsAppConfirmation(params: {
	ctx: CheckoutContext;
	phone: E164PhoneNumber;
}): Promise<void> {
	if (!params.ctx.whatsappMessenger) {
		return;
	}

	await params.ctx.whatsappMessenger.sendMessage({
		to: params.phone,
		response: `You're live. Here's what I'll do for you:


🤝 Introductions — aligned people you should know
🍷 Dinners — curated tables in your city
✨ Events — retreats, parties, and experiences

In the near future I'll also be able to provide lifestyle tools and deal flow. My team is on it!

I'll reach out when I find something relevant. You can also message me anytime to ask for intros and which events/dinners are going on.
`,
	});
}

interface NotificationTask {
	channel: "welcome_email" | "whatsapp_confirmation";
	run: () => Promise<void>;
	extractErrorMetadata?: (
		error: unknown,
	) => Record<string, unknown> | undefined;
}

function buildErrorDetails(
	task: NotificationTask,
	error: unknown,
	result: CompletedTransactionResult,
): Record<string, unknown> {
	const attempts = getAttemptsFromError(error);
	const providerMetadata = task.extractErrorMetadata?.(error);

	return {
		channel: task.channel,
		userId: result.userId,
		subscriptionId: result.subscriptionId,
		tierId: result.tierId,
		email: result.email,
		phone: result.phone,
		...(attempts !== undefined && { attempts }),
		...(providerMetadata !== undefined && { providerMetadata }),
	};
}

export async function dispatchCompletionNotifications(params: {
	ctx: CheckoutContext;
	result: CompletedTransactionResult;
}): Promise<void> {
	const tasks: NotificationTask[] = [
		{
			channel: "welcome_email",
			run: () =>
				sendWelcomeEmail({
					ctx: params.ctx,
					result: params.result,
				}),
		},
		{
			channel: "whatsapp_confirmation",
			run: () =>
				sendWhatsAppConfirmation({
					ctx: params.ctx,
					phone: params.result.phone,
				}),
			extractErrorMetadata: params.ctx.whatsappMessenger?.getErrorMetadata,
		},
	];

	const notificationResults = await Promise.allSettled(
		tasks.map((task) => task.run()),
	);

	notificationResults.forEach((notificationResult, index) => {
		if (notificationResult.status !== "rejected") {
			return;
		}

		const task = tasks[index];
		if (!task) {
			return;
		}

		const reason =
			notificationResult.reason instanceof Error
				? notificationResult.reason.message
				: String(notificationResult.reason);

		params.ctx.logger.error({
			event: "memberships.process_checkout.notification_dispatch_failed",
			error: reason,
			exception:
				notificationResult.reason instanceof Error
					? notificationResult.reason
					: undefined,
			details: buildErrorDetails(
				task,
				notificationResult.reason,
				params.result,
			),
		});
	});
}
