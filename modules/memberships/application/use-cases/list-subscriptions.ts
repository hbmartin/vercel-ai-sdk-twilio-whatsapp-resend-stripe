import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { MembershipTierId, SubscriptionStatus } from "../../domain";
import type {
	SubscriptionListParams,
	SubscriptionRepository,
	SubscriptionWithUser,
} from "../ports/subscription-repository";

export namespace ListSubscriptions {
	export interface Params {
		status?: SubscriptionStatus | undefined;
		tierId?: MembershipTierId | undefined;
		search?: string | undefined;
		limit?: number | undefined;
		offset?: number | undefined;
	}

	export interface Result {
		subscriptions: SubscriptionWithUser[];
		total: number;
	}
}

export interface ListSubscriptionsDependencies {
	subscriptionRepository: SubscriptionRepository;
	logger?: Logger | undefined;
}

export function createListSubscriptions(
	dependencies: ListSubscriptionsDependencies,
) {
	const { subscriptionRepository } = dependencies;
	const logger =
		dependencies.logger ?? createLogger("memberships.list_subscriptions");

	return async function listSubscriptions(
		params: ListSubscriptions.Params,
	): Promise<ListSubscriptions.Result> {
		const listParams: SubscriptionListParams = {
			filters: {
				status: params.status,
				tierId: params.tierId,
				search: params.search,
			},
			limit: params.limit,
			offset: params.offset,
		};

		logger.info({
			event: "memberships.list_subscriptions.started",
			details: {
				status: params.status,
				tierId: params.tierId,
				hasSearch: !!params.search,
				limit: params.limit,
				offset: params.offset,
			},
		});

		const result = await subscriptionRepository.list(listParams);

		logger.info({
			event: "memberships.list_subscriptions.completed",
			details: {
				resultCount: result.subscriptions.length,
				total: result.total,
			},
		});

		return result;
	};
}
