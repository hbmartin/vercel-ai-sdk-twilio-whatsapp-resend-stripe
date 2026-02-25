"use client";

import { RefreshCw } from "lucide-react";
import type { ReactElement } from "react";

interface FunnelRefreshButtonProps {
	isPending: boolean;
	onRefresh: () => void;
}

export function FunnelRefreshButton({
	isPending,
	onRefresh,
}: FunnelRefreshButtonProps): ReactElement {
	return (
		<button
			className="inline-flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm hover:bg-muted/50 disabled:opacity-50"
			disabled={isPending}
			onClick={onRefresh}
			type="button"
		>
			<RefreshCw className={`h-4 w-4 ${isPending ? "animate-spin" : ""}`} />
			Refresh
		</button>
	);
}
