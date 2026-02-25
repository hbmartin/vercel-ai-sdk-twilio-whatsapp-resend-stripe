import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { SubscriptionStatus } from "@/modules/memberships";
import type { FunnelUserRow, UserRepository } from "../ports/user-repository";

export const FUNNEL_STAGES = [
	"activated",
	"onboarding",
	"awaiting_trial",
	"checkout_started",
	"started_trial",
	"paid",
	"billing_issue",
	"closed",
] as const;

export type FunnelStage = (typeof FUNNEL_STAGES)[number];

export interface FunnelUser extends FunnelUserRow {
	stage: FunnelStage;
}

export interface FunnelStats {
	total: number;
	activated: number;
	onboarding: number;
	awaitingTrial: number;
	checkoutStarted: number;
	startedTrial: number;
	paid: number;
	billingIssue: number;
	closed: number;
}

export interface FunnelData {
	byStage: Record<FunnelStage, FunnelUser[]>;
	stats: FunnelStats;
	generatedAtIso: string;
}

const BILLING_ISSUE_STATUSES = new Set<SubscriptionStatus>([
	"past_due",
	"unpaid",
	"incomplete",
	"incomplete_expired",
	"paused",
]);

export function classifyStage(row: FunnelUserRow): FunnelStage {
	if (row.status === "revoked" || row.status === "expired") {
		return "closed";
	}

	const s = row.subscriptionStatus;
	if (s === "canceled") {
		return "closed";
	}
	if (s && BILLING_ISSUE_STATUSES.has(s)) {
		return "billing_issue";
	}
	if (s === "active") {
		return "paid";
	}
	if (s === "trialing") {
		return "started_trial";
	}

	if (row.status === "payment_link_sent") {
		return "checkout_started";
	}
	if (row.onboardingProfile !== null) {
		return "awaiting_trial";
	}
	if (row.lastMessageAt !== null) {
		return "onboarding";
	}

	return "activated";
}

function buildEmptyByStage(): Record<FunnelStage, FunnelUser[]> {
	return {
		activated: [],
		onboarding: [],
		awaiting_trial: [],
		checkout_started: [],
		started_trial: [],
		paid: [],
		billing_issue: [],
		closed: [],
	};
}

export interface GetFunnelDataDependencies {
	userRepository: Pick<UserRepository, "listExternalUsersForFunnel">;
	clock: Pick<Clock, "now">;
}

export function createGetFunnelData(
	deps: GetFunnelDataDependencies,
): () => Promise<FunnelData> {
	return async function getFunnelData(): Promise<FunnelData> {
		const rows = await deps.userRepository.listExternalUsersForFunnel();

		const byStage = buildEmptyByStage();

		for (const row of rows) {
			const stage = classifyStage(row);
			const funnelUser: FunnelUser = { ...row, stage };
			byStage[stage].push(funnelUser);
		}

		return {
			byStage,
			stats: {
				total: rows.length,
				activated: byStage.activated.length,
				onboarding: byStage.onboarding.length,
				awaitingTrial: byStage.awaiting_trial.length,
				checkoutStarted: byStage.checkout_started.length,
				startedTrial: byStage.started_trial.length,
				paid: byStage.paid.length,
				billingIssue: byStage.billing_issue.length,
				closed: byStage.closed.length,
			},
			generatedAtIso: deps.clock.now().toISOString(),
		};
	};
}
