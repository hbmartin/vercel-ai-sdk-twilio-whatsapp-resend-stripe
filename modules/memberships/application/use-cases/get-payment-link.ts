import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { Logger } from "@/modules/kernel/observability";
import { createLogger } from "@/modules/kernel/observability";
import type { UserId, UserRepository } from "@/modules/users";
import type { SendPaymentLinkResult } from "../../domain";
import type { InviteRepository } from "../ports/invite-repository";
import type { StripeGateway } from "../ports/stripe-gateway";
import { executePaymentLinkFlow } from "./payment-link-shared";

const EVENT_PREFIX = "memberships.get_payment_link";

export namespace GetPaymentLink {
	export interface Params {
		userId: UserId;
	}

	export type Result = SendPaymentLinkResult;
}

export interface GetPaymentLinkDependencies {
	inviteRepository: InviteRepository;
	userRepository: UserRepository;
	clock: Clock;
	baseUrl: string;
	stripeGateway?: StripeGateway | undefined;
	logger?: Logger | undefined;
}

export function createGetPaymentLink(dependencies: GetPaymentLinkDependencies) {
	const logger =
		dependencies.logger ?? createLogger("memberships.get_payment_link");

	return function getPaymentLink(
		params: GetPaymentLink.Params,
	): Promise<GetPaymentLink.Result> {
		return executePaymentLinkFlow({
			dependencies,
			logger,
			eventPrefix: EVENT_PREFIX,
			userId: params.userId,
		});
	};
}
