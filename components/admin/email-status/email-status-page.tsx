"use client";

import { RefreshCw } from "lucide-react";
import { useState, useTransition } from "react";
import {
	getEmailStatusSummary,
	listEmailStatuses,
} from "@/app/admin/actions/email-status";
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
import {
	EMAIL_STATUSES,
	type EmailStatus,
	type EmailStatusRecord,
	type EmailStatusSummary,
} from "@/modules/email";
import { formatRelativeTime } from "@/modules/kernel/time/format-relative-time";

interface EmailStatusPageProps {
	initialRecords: EmailStatusRecord[];
	initialSummary: EmailStatusSummary;
}

function capitalize(s: string): string {
	return s.charAt(0).toUpperCase() + s.slice(1);
}

const STATUS_OPTIONS: ReadonlyArray<{
	label: string;
	value: EmailStatus | "all";
}> = [
	{ label: "All", value: "all" },
	...EMAIL_STATUSES.map((status) => ({
		label: capitalize(status),
		value: status,
	})),
] as const;

const STATUS_BADGE_VARIANT: Record<
	EmailStatus,
	"default" | "secondary" | "destructive" | "outline"
> = {
	bounced: "destructive",
	clicked: "outline",
	complained: "destructive",
	delivered: "default",
	delivery_delayed: "secondary",
	failed: "destructive",
	opened: "outline",
	received: "secondary",
	scheduled: "secondary",
	sent: "secondary",
	suppressed: "destructive",
};

const DEFAULT_LIMIT = 50;

function mergeRefreshResults(
	recordsResult: Awaited<ReturnType<typeof listEmailStatuses>>,
	summaryResult: Awaited<ReturnType<typeof getEmailStatusSummary>>,
	prev: { records: EmailStatusRecord[]; summary: EmailStatusSummary },
): {
	records: EmailStatusRecord[];
	summary: EmailStatusSummary;
	error?: string;
} {
	const errors: string[] = [];
	if (!recordsResult.success) {
		errors.push(recordsResult.error);
	}
	if (!summaryResult.success) {
		errors.push(summaryResult.error);
	}
	return {
		records: recordsResult.success ? recordsResult.records : prev.records,
		summary: summaryResult.success ? summaryResult.summary : prev.summary,
		...(errors.length > 0 ? { error: errors.join("; ") } : {}),
	};
}

export function EmailStatusPage({
	initialRecords,
	initialSummary,
}: EmailStatusPageProps) {
	const [statusFilter, setStatusFilter] = useState<EmailStatus | "all">("all");
	const [state, setState] = useState<{
		records: EmailStatusRecord[];
		summary: EmailStatusSummary;
		error?: string;
	}>({ records: initialRecords, summary: initialSummary });
	const [isRefreshing, startRefresh] = useTransition();

	const refreshStatuses = () => {
		startRefresh(async () => {
			const [recordsResult, summaryResult] = await Promise.all([
				listEmailStatuses({
					limit: DEFAULT_LIMIT,
					...(statusFilter !== "all" ? { status: statusFilter } : {}),
				}),
				getEmailStatusSummary(),
			]);
			setState((prev) =>
				mergeRefreshResults(recordsResult, summaryResult, prev),
			);
		});
	};

	return (
		<div className="space-y-6">
			<div className="flex items-center justify-between">
				<div className="flex items-center gap-2">
					<h1 className="font-semibold text-xl">Email Status</h1>
					{state.error && (
						<span className="text-destructive text-sm">{state.error}</span>
					)}
				</div>
				<div className="flex items-center gap-2">
					<select
						className="rounded-md border bg-background px-2 py-1 text-sm"
						onChange={(event) => {
							setStatusFilter(event.currentTarget.value as EmailStatus | "all");
						}}
						value={statusFilter}
					>
						{STATUS_OPTIONS.map((option) => (
							<option key={option.value} value={option.value}>
								{option.label}
							</option>
						))}
					</select>
					<Button
						disabled={isRefreshing}
						onClick={refreshStatuses}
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
			</div>

			<div className="grid gap-4 md:grid-cols-4">
				{EMAIL_STATUSES.map((status) => (
					<div className="rounded-md border p-4" key={status}>
						<p className="text-muted-foreground text-sm">
							{capitalize(status)} (24h)
						</p>
						<p className="font-semibold text-2xl">{state.summary[status]}</p>
					</div>
				))}
			</div>

			{state.records.length === 0 ? (
				<div className="rounded-md border p-8 text-center text-muted-foreground">
					No email status records yet
				</div>
			) : (
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>Status</TableHead>
							<TableHead>External ID</TableHead>
							<TableHead>Recipient</TableHead>
							<TableHead>Subject</TableHead>
							<TableHead>Updated</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{state.records.map((record) => (
							<TableRow key={record.id}>
								<TableCell>
									<Badge variant={STATUS_BADGE_VARIANT[record.status]}>
										{record.status}
									</Badge>
								</TableCell>
								<TableCell className="font-mono text-xs">
									{record.externalId ?? "—"}
								</TableCell>
								<TableCell>
									{typeof record.metadata?.["to"] === "string"
										? record.metadata["to"]
										: Array.isArray(record.metadata?.["to"])
											? record.metadata["to"].join(", ")
											: "—"}
								</TableCell>
								<TableCell>
									{typeof record.metadata?.["subject"] === "string"
										? record.metadata["subject"]
										: "—"}
								</TableCell>
								<TableCell>
									{formatRelativeTime(record.lastUpdatedAt)}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			)}
		</div>
	);
}
