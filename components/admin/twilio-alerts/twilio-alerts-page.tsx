"use client";

import { RefreshCw, TriangleAlert } from "lucide-react";
import { useState, useTransition } from "react";
import { getDeliverySummary, listDebuggerEvents } from "@/app/admin/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { formatRelativeTime } from "@/modules/kernel/time/format-relative-time";
import type { TwilioDebuggerEvent } from "@/modules/whatsapp/domain";

interface DeliverySummary {
	sent: number;
	delivered: number;
	failed: number;
	read: number;
}

interface TwilioAlertsPageProps {
	initialEvents: TwilioDebuggerEvent[];
	initialSummary: DeliverySummary;
}

const LEVEL_BADGE_VARIANTS: Record<
	TwilioDebuggerEvent["level"],
	"default" | "secondary" | "destructive" | "outline"
> = {
	ERROR: "destructive",
	WARNING: "outline",
};

const DEFAULT_LIMIT = 50;

function mergeRefreshResults(
	eventsResult: Awaited<ReturnType<typeof listDebuggerEvents>>,
	summaryResult: Awaited<ReturnType<typeof getDeliverySummary>>,
	prev: { events: TwilioDebuggerEvent[]; summary: DeliverySummary },
): { events: TwilioDebuggerEvent[]; summary: DeliverySummary; error?: string } {
	const errors: string[] = [];
	if (!eventsResult.success) {
		errors.push(eventsResult.error);
	}
	if (!summaryResult.success) {
		errors.push(summaryResult.error);
	}
	return {
		events: eventsResult.success ? eventsResult.events : prev.events,
		summary: summaryResult.success ? summaryResult.summary : prev.summary,
		...(errors.length > 0 && { error: errors.join("; ") }),
	};
}

export function TwilioAlertsPage({
	initialEvents,
	initialSummary,
}: TwilioAlertsPageProps) {
	const [state, setState] = useState<{
		events: TwilioDebuggerEvent[];
		summary: DeliverySummary;
		error?: string;
	}>({
		events: initialEvents,
		summary: initialSummary,
	});
	const [isRefreshing, startRefresh] = useTransition();

	const refreshAlerts = () => {
		startRefresh(async () => {
			const [eventsResult, summaryResult] = await Promise.all([
				listDebuggerEvents({ limit: DEFAULT_LIMIT }),
				getDeliverySummary(),
			]);
			setState((prev) =>
				mergeRefreshResults(eventsResult, summaryResult, prev),
			);
		});
	};

	return (
		<div className="space-y-6">
			<div className="flex items-center justify-between">
				<div className="flex items-center gap-2">
					<h1 className="font-semibold text-xl">Twilio Alerts</h1>
					{state.error && (
						<span className="text-destructive text-sm">{state.error}</span>
					)}
				</div>
				<Button
					disabled={isRefreshing}
					onClick={refreshAlerts}
					size="sm"
					type="button"
					variant="outline"
				>
					<RefreshCw
						className={`mr-2 h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`}
					/>
					{isRefreshing ? "Refreshing..." : "Refresh"}
				</Button>
			</div>

			<div className="grid gap-4 md:grid-cols-4">
				<div className="rounded-md border p-4">
					<p className="text-muted-foreground text-sm">Sent</p>
					<p className="font-semibold text-2xl">{state.summary.sent}</p>
				</div>
				<div className="rounded-md border p-4">
					<p className="text-muted-foreground text-sm">Delivered</p>
					<p className="font-semibold text-2xl">{state.summary.delivered}</p>
				</div>
				<div className="rounded-md border p-4">
					<p className="text-muted-foreground text-sm">Read</p>
					<p className="font-semibold text-2xl">{state.summary.read}</p>
				</div>
				<div className="rounded-md border p-4">
					<p className="text-muted-foreground text-sm">Failed</p>
					<p className="font-semibold text-2xl">{state.summary.failed}</p>
				</div>
			</div>

			{state.events.length === 0 ? (
				<div className="rounded-md border p-8 text-center text-muted-foreground">
					No debugger events yet
				</div>
			) : (
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>Level</TableHead>
							<TableHead>Error Code</TableHead>
							<TableHead>Resource</TableHead>
							<TableHead>Received</TableHead>
							<TableHead>More Info</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{state.events.map((event) => (
							<TableRow key={event.id}>
								<TableCell>
									<div className="flex items-center gap-2">
										<TriangleAlert className="h-4 w-4 text-muted-foreground" />
										<Badge variant={LEVEL_BADGE_VARIANTS[event.level]}>
											{event.level}
										</Badge>
									</div>
								</TableCell>
								<TableCell>{event.errorCode ?? "—"}</TableCell>
								<TableCell>{event.resourceSid ?? "—"}</TableCell>
								<TableCell>{formatRelativeTime(event.receivedAt)}</TableCell>
								<TableCell>
									{event.moreInfoUrl ? (
										<span className="text-muted-foreground text-sm">
											{event.moreInfoUrl}
										</span>
									) : (
										"—"
									)}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			)}
		</div>
	);
}
