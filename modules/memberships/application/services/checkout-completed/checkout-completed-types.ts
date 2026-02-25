import type { EmailGateway } from "@/modules/email";
import type { NormalizedEmail } from "@/modules/kernel";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type {
	E164PhoneNumber,
	UserId,
	UserName,
} from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import type {
	MembershipSubscriptionId,
	MembershipTier,
	MembershipTierId,
} from "../../../domain";
import type { MembershipMessenger } from "../../ports/membership-messenger";
import type { MembershipTransactionRunner } from "../../ports/membership-transaction-runner";
import type { StripeGateway } from "../../ports/stripe-gateway";
export type NotifyExternalPostPaymentStatus = (params: {
	userId: UserId;
}) => Promise<void>;

export interface CheckoutContext {
	stripeGateway: StripeGateway;
	transactionRunner: MembershipTransactionRunner;
	emailGateway: EmailGateway;
	sendCheckoutReceipt: boolean;
	whatsappMessenger?: MembershipMessenger | undefined;
	notifyExternalPostPaymentStatus?: NotifyExternalPostPaymentStatus | undefined;
	clock: Clock;
	idGenerator: IdGenerator;
	getTierById: (tierId: MembershipTierId) => Promise<MembershipTier | null>;
	whatsappRedirectUrl: string;
	whatsappQrCodeUrl: string | null;
	brandImageUrl: string | undefined;
	brandHomepageUrl: string | undefined;
	logger: Logger;
}

export type TransactionResult =
	| { status: "failed" }
	| { status: "already_processed" }
	| {
			status: "completed";
			userId: UserId;
			subscriptionId: MembershipSubscriptionId;
			email: NormalizedEmail;
			name: UserName;
			phone: E164PhoneNumber;
			tierId: MembershipTierId;
	  };
