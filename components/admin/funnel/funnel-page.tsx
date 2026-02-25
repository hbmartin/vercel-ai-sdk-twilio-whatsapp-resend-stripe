"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { getFunnelData } from "@/app/admin/actions/funnel/funnel-actions";
import type {
	FunnelData,
	FunnelStage,
} from "@/modules/users/application/use-cases/get-funnel-data";
import { FUNNEL_STAGES } from "@/modules/users/application/use-cases/get-funnel-data";
import { FunnelColumn } from "./funnel-column";
import { FunnelRefreshButton } from "./funnel-refresh-button";
import { FunnelStatsHeader } from "./funnel-stats-header";

function formatDate(isoDate: string): string {
	return new Date(isoDate).toLocaleString();
}

const STAGE_LABELS: Record<FunnelStage, string> = {
	activated: "Activated",
	onboarding: "Onboarding",
	awaiting_trial: "Awaiting trial",
	checkout_started: "Checkout started",
	started_trial: "Started trial",
	paid: "Paid",
	billing_issue: "Billing issue",
	closed: "Closed",
};

export function FunnelPage() {
	const [data, setData] = useState<FunnelData | null>(null);
	const [isPending, startTransition] = useTransition();
	const [error, setError] = useState<string | null>(null);

	const loadData = useCallback(() => {
		startTransition(async () => {
			setError(null);
			try {
				const result = await getFunnelData();
				if (result.success) {
					setData({
						byStage: result.byStage,
						stats: result.stats,
						generatedAtIso: result.generatedAtIso,
					});
				} else {
					setError(result.error ?? "Failed to load funnel data");
				}
			} catch {
				setError("Unable to load funnel data right now. Please try again.");
			}
		});
	}, []);

	useEffect(() => {
		loadData();
	}, [loadData]);

	return (
		<div>
			<div className="mb-6 flex items-center justify-between">
				<div>
					<h1 className="font-bold text-2xl">Funnel</h1>
					<p className="text-muted-foreground">External user pipeline stages</p>
					{data && (
						<p className="mt-1 text-muted-foreground text-xs">
							Last refreshed: {formatDate(data.generatedAtIso)}
						</p>
					)}
				</div>
				<FunnelRefreshButton isPending={isPending} onRefresh={loadData} />
			</div>

			{error && (
				<div className="mb-4 flex items-center justify-between rounded-lg bg-red-500/20 p-3 text-red-400">
					<span>{error}</span>
					<button
						className="rounded border border-red-400 px-3 py-1 text-sm hover:bg-red-500/20"
						onClick={loadData}
						type="button"
					>
						Retry
					</button>
				</div>
			)}

			{data && (
				<>
					<FunnelStatsHeader stats={data.stats} />
					<div className="mt-6 flex gap-4 overflow-x-auto pb-4">
						{FUNNEL_STAGES.map((stage) => (
							<FunnelColumn
								key={stage}
								label={STAGE_LABELS[stage]}
								users={data.byStage[stage]}
							/>
						))}
					</div>
				</>
			)}

			{!(data || error) && isPending && (
				<div className="animate-pulse p-4 text-muted-foreground">
					Loading funnel data...
				</div>
			)}
		</div>
	);
}
