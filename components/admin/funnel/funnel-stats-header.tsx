import type { ReactElement } from "react";
import type { FunnelStats } from "@/modules/users";

interface FunnelStatsHeaderProps {
	stats: FunnelStats;
}

interface StatCard {
	label: string;
	value: number;
	color: string;
}

export function FunnelStatsHeader({
	stats,
}: FunnelStatsHeaderProps): ReactElement {
	const cards: StatCard[] = [
		{
			label: "Total",
			value: stats.total,
			color: "bg-gray-500/20 text-gray-300",
		},
		{
			label: "Activated",
			value: stats.activated,
			color: "bg-slate-500/20 text-slate-400",
		},
		{
			label: "Onboarding",
			value: stats.onboarding,
			color: "bg-cyan-500/20 text-cyan-400",
		},
		{
			label: "Awaiting trial",
			value: stats.awaitingTrial,
			color: "bg-amber-500/20 text-amber-400",
		},
		{
			label: "Checkout started",
			value: stats.checkoutStarted,
			color: "bg-orange-500/20 text-orange-400",
		},
		{
			label: "Started trial",
			value: stats.startedTrial,
			color: "bg-blue-500/20 text-blue-400",
		},
		{
			label: "Paid",
			value: stats.paid,
			color: "bg-green-500/20 text-green-400",
		},
		{
			label: "Billing issue",
			value: stats.billingIssue,
			color: "bg-red-500/20 text-red-400",
		},
		{
			label: "Closed",
			value: stats.closed,
			color: "bg-gray-500/20 text-gray-400",
		},
	];

	return (
		<div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-9">
			{cards.map((card) => (
				<div className={`rounded-lg p-3 ${card.color}`} key={card.label}>
					<div className="font-bold text-2xl">{card.value}</div>
					<div className="text-xs">{card.label}</div>
				</div>
			))}
		</div>
	);
}
