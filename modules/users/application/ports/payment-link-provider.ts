import type { UserId } from "@/modules/kernel/domain";

export type PaymentLinkOutcome =
	| { status: "success"; url: string }
	| { status: "failure"; error?: string };

export interface PaymentLinkProvider {
	fetchPaymentLinkUrl: (userId: UserId) => Promise<PaymentLinkOutcome>;
}
