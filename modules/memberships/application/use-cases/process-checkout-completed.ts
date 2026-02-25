import type { EmailGateway } from "@/modules/email";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type { UserId } from "@/modules/kernel/domain";
import { AppError } from "@/modules/kernel/domain/errors";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	MembershipSubscriptionId,
	MembershipTier,
	MembershipTierId,
	StripeCheckoutSessionId,
	StripeSubscriptionId,
} from "../../domain";
import type { MembershipMessenger } from "../ports/membership-messenger";
import type { MembershipTransactionRunner } from "../ports/membership-transaction-runner";
import type {
	StripeCheckoutSession,
	StripeGateway,
} from "../ports/stripe-gateway";
import {
	resolveCheckoutSessionMetadata,
	resolveCheckoutSubscriptionData,
} from "../services/checkout-completed/checkout-completed-metadata";
import { dispatchCompletionNotifications } from "../services/checkout-completed/checkout-completed-notifications";
import {
	fetchStripeSubscription,
	getCompletedCheckoutSession,
} from "../services/checkout-completed/checkout-completed-session";
import { createCheckoutTransaction } from "../services/checkout-completed/checkout-completed-transaction";
import type {
	CheckoutContext,
	NotifyExternalPostPaymentStatus,
	TransactionResult,
} from "../services/checkout-completed/checkout-completed-types";

export namespace ProcessCheckoutCompleted {
	export type FailureReason =
		| "session_not_complete"
		| "missing_metadata"
		| "invalid_metadata"
		| "missing_subscription_data"
		| "transaction_failed";

	export interface SuccessResult {
		success: true;
		userId?: UserId | undefined;
		subscriptionId?: MembershipSubscriptionId | undefined;
		stripeSubscriptionId?: StripeSubscriptionId | undefined;
	}

	export interface FailureResult {
		success: false;
		reason: FailureReason;
	}

	export interface Params {
		sessionId: StripeCheckoutSessionId;
	}

	export type Result = SuccessResult | FailureResult;
}

export interface ProcessCheckoutCompletedDependencies {
	stripeGateway: StripeGateway;
	transactionRunner: MembershipTransactionRunner;
	emailGateway: EmailGateway;
	sendCheckoutReceipt: boolean;
	whatsappMessenger?: MembershipMessenger | undefined;
	notifyExternalPostPaymentStatus?: NotifyExternalPostPaymentStatus | undefined;
	clock: Clock;
	idGenerator: IdGenerator;
	logger?: Logger | undefined;
	getTierById: (tierId: MembershipTierId) => Promise<MembershipTier | null>;
	whatsappRedirectUrl: string;
	whatsappQrCodeUrl: string | null;
	brandImageUrl: string | undefined;
	brandHomepageUrl: string | undefined;
}

export type ProcessCheckoutCompletedFn = (
	params: ProcessCheckoutCompleted.Params,
) => Promise<ProcessCheckoutCompleted.Result>;

function createCheckoutContext(
	dependencies: ProcessCheckoutCompletedDependencies,
): CheckoutContext {
	return {
		stripeGateway: dependencies.stripeGateway,
		transactionRunner: dependencies.transactionRunner,
		emailGateway: dependencies.emailGateway,
		sendCheckoutReceipt: dependencies.sendCheckoutReceipt,
		whatsappMessenger: dependencies.whatsappMessenger,
		notifyExternalPostPaymentStatus:
			dependencies.notifyExternalPostPaymentStatus,
		clock: dependencies.clock,
		idGenerator: dependencies.idGenerator,
		getTierById: dependencies.getTierById,
		whatsappRedirectUrl: dependencies.whatsappRedirectUrl,
		whatsappQrCodeUrl: dependencies.whatsappQrCodeUrl,
		brandImageUrl: dependencies.brandImageUrl,
		brandHomepageUrl: dependencies.brandHomepageUrl,
		logger: dependencies.logger ?? createLogger("memberships.process.checkout"),
	};
}

type CheckoutTransactionExecutionResult =
	| { status: "missing_metadata" }
	| { status: "invalid_metadata" }
	| { status: "missing_subscription_data" }
	| {
			status: "ready";
			result: TransactionResult;
			stripeSubscriptionId: StripeSubscriptionId;
	  };

async function runCompletedCheckoutTransaction(params: {
	ctx: CheckoutContext;
	sessionId: StripeCheckoutSessionId;
	session: StripeCheckoutSession;
}): Promise<CheckoutTransactionExecutionResult> {
	const metadata = resolveCheckoutSessionMetadata({
		ctx: params.ctx,
		sessionId: params.sessionId,
		session: params.session,
	});
	if (metadata.status === "missing") {
		return { status: "missing_metadata" };
	}
	if (metadata.status === "invalid") {
		return { status: "invalid_metadata" };
	}

	const subscriptionData = resolveCheckoutSubscriptionData({
		ctx: params.ctx,
		sessionId: params.sessionId,
		session: params.session,
	});
	if (!subscriptionData) {
		return { status: "missing_subscription_data" };
	}

	const { stripeSubscription, invoiceUrl } = await fetchStripeSubscription({
		ctx: params.ctx,
		stripeSubscriptionId: subscriptionData.subscriptionId,
		sessionId: params.sessionId,
	});

	const transaction = createCheckoutTransaction({
		ctx: params.ctx,
		session: params.session,
		token: metadata.metadata.token,
		tierId: metadata.metadata.tierId,
		stripeSubscriptionId: subscriptionData.subscriptionId,
		stripeCustomerId: subscriptionData.customerId,
		stripeSubscription,
		invoiceUrl,
		sessionId: params.sessionId,
		inviteToken: metadata.metadata.inviteToken,
	});

	try {
		const result = await params.ctx.transactionRunner.run(transaction);
		return {
			status: "ready",
			result,
			stripeSubscriptionId: subscriptionData.subscriptionId,
		};
	} catch (error) {
		if (error instanceof AppError) {
			throw error;
		}
		params.ctx.logger.error({
			event: "memberships.process_checkout.transaction_failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error instanceof Error ? error : undefined,
			details: { sessionId: params.sessionId },
		});
		return {
			status: "ready",
			result: { status: "failed" },
			stripeSubscriptionId: subscriptionData.subscriptionId,
		};
	}
}

type TransactionFinalizer = (
	ctx: CheckoutContext,
	result: TransactionResult,
) => Promise<ProcessCheckoutCompleted.Result>;

async function syncExternalPostPaymentStatus(params: {
	ctx: CheckoutContext;
	userId: UserId;
}): Promise<void> {
	if (!params.ctx.notifyExternalPostPaymentStatus) {
		return;
	}

	try {
		await params.ctx.notifyExternalPostPaymentStatus({
			userId: params.userId,
		});
	} catch (error) {
		params.ctx.logger.warn({
			event: "memberships.process_checkout.external_status_update_failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error instanceof Error ? error : undefined,
			details: { userId: params.userId },
		});
	}
}

const transactionFinalizers: Record<
	TransactionResult["status"],
	TransactionFinalizer
> = {
	failed: async () => ({ success: false, reason: "transaction_failed" }),
	already_processed: async () => ({ success: true }),
	completed: async (ctx, result) => {
		if (result.status !== "completed") {
			return { success: false, reason: "transaction_failed" };
		}
		await dispatchCompletionNotifications({
			ctx,
			result,
		});
		await syncExternalPostPaymentStatus({
			ctx,
			userId: result.userId,
		});
		return {
			success: true,
			userId: result.userId,
			subscriptionId: result.subscriptionId,
		};
	},
};

function finalizeCheckoutResult(
	ctx: CheckoutContext,
	result: TransactionResult,
): Promise<ProcessCheckoutCompleted.Result> {
	return transactionFinalizers[result.status](ctx, result);
}

export function createProcessCheckoutCompleted(
	dependencies: ProcessCheckoutCompletedDependencies,
): ProcessCheckoutCompletedFn {
	const ctx = createCheckoutContext(dependencies);

	return async function processCheckoutCompleted(
		params: ProcessCheckoutCompleted.Params,
	): Promise<ProcessCheckoutCompleted.Result> {
		const session = await getCompletedCheckoutSession({
			ctx,
			sessionId: params.sessionId,
		});
		if (!session) {
			return { success: false, reason: "session_not_complete" };
		}

		const executionResult = await runCompletedCheckoutTransaction({
			ctx,
			sessionId: params.sessionId,
			session,
		});
		switch (executionResult.status) {
			case "missing_metadata":
				return { success: false, reason: "missing_metadata" };
			case "invalid_metadata":
				return { success: false, reason: "invalid_metadata" };
			case "missing_subscription_data":
				return { success: false, reason: "missing_subscription_data" };
			case "ready": {
				const finalized = await finalizeCheckoutResult(
					ctx,
					executionResult.result,
				);
				if (finalized.success) {
					return {
						...finalized,
						stripeSubscriptionId: executionResult.stripeSubscriptionId,
					};
				}
				return finalized;
			}
		}
	};
}
