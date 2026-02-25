"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { listSubscriptions } from "@/app/admin/actions/subscriptions/subscriptions-actions";
import type {
	SubscriptionStatus,
	SubscriptionWithUser,
} from "@/modules/memberships/domain";

const STATUS_COLORS: Record<SubscriptionStatus, string> = {
	trialing: "bg-blue-500/20 text-blue-400",
	active: "bg-green-500/20 text-green-400",
	past_due: "bg-yellow-500/20 text-yellow-400",
	canceled: "bg-gray-500/20 text-gray-400",
	unpaid: "bg-red-500/20 text-red-400",
	incomplete: "bg-orange-500/20 text-orange-400",
	incomplete_expired: "bg-gray-500/20 text-gray-400",
	paused: "bg-purple-500/20 text-purple-400",
};

export function SubscriptionsPage() {
	const [subscriptions, setSubscriptions] = useState<SubscriptionWithUser[]>(
		[],
	);
	const [total, setTotal] = useState(0);
	const [search, setSearch] = useState("");
	const [debouncedSearch, setDebouncedSearch] = useState(search);
	const [statusFilter, setStatusFilter] = useState<SubscriptionStatus | "">("");
	const [isPending, startTransition] = useTransition();
	const [subscriptionsError, setSubscriptionsError] = useState<string | null>(
		null,
	);

	useEffect(() => {
		const timeoutId = setTimeout(() => {
			setDebouncedSearch(search.trim());
		}, 300);

		return () => {
			clearTimeout(timeoutId);
		};
	}, [search]);

	const loadSubscriptions = useCallback(() => {
		startTransition(async () => {
			setSubscriptionsError(null);
			try {
				const result = await listSubscriptions({
					...(debouncedSearch && { search: debouncedSearch }),
					...(statusFilter && { status: statusFilter }),
				});
				if (result.success) {
					setSubscriptions(result.subscriptions);
					setTotal(result.total);
				} else {
					setSubscriptions([]);
					setTotal(0);
					setSubscriptionsError(result.error ?? "Failed to load subscriptions");
				}
			} catch {
				setSubscriptions([]);
				setTotal(0);
				setSubscriptionsError(
					"Unable to load subscriptions right now. Please try again.",
				);
			}
		});
	}, [debouncedSearch, statusFilter]);

	useEffect(() => {
		loadSubscriptions();
	}, [loadSubscriptions]);

	return (
		<div>
			<div className="mb-6">
				<h1 className="font-bold text-2xl">Membership Subscriptions</h1>
				<p className="text-muted-foreground">
					View and manage member subscriptions
				</p>
			</div>

			{subscriptionsError && (
				<div className="mb-4 flex items-center justify-between rounded-lg bg-red-500/20 p-3 text-red-400">
					<span>{subscriptionsError}</span>
					<button
						className="rounded border border-red-400 px-3 py-1 text-sm hover:bg-red-500/20"
						onClick={loadSubscriptions}
						type="button"
					>
						Retry
					</button>
				</div>
			)}

			<div className="mb-4 flex gap-4">
				<input
					className="w-full max-w-md rounded-lg border bg-background px-3 py-2"
					onChange={(e) => setSearch(e.target.value)}
					placeholder="Search by email or phone..."
					type="text"
					value={search}
				/>
				<select
					className="rounded-lg border bg-background px-3 py-2"
					onChange={(e) =>
						setStatusFilter(e.target.value as SubscriptionStatus | "")
					}
					value={statusFilter}
				>
					<option value="">All Statuses</option>
					<option value="trialing">Trialing</option>
					<option value="active">Active</option>
					<option value="past_due">Past Due</option>
					<option value="canceled">Canceled</option>
					<option value="paused">Paused</option>
					<option value="unpaid">Unpaid</option>
					<option value="incomplete">Incomplete</option>
					<option value="incomplete_expired">Incomplete Expired</option>
				</select>
			</div>

			<div className="rounded-lg border">
				<table className="w-full">
					<thead className="border-b bg-muted/50">
						<tr>
							<th className="px-4 py-3 text-left font-medium text-sm">Email</th>
							<th className="px-4 py-3 text-left font-medium text-sm">Phone</th>
							<th className="px-4 py-3 text-left font-medium text-sm">Tier</th>
							<th className="px-4 py-3 text-left font-medium text-sm">
								Status
							</th>
							<th className="px-4 py-3 text-left font-medium text-sm">
								Trial Ends
							</th>
							<th className="px-4 py-3 text-left font-medium text-sm">
								Renewal
							</th>
							<th className="px-4 py-3 text-left font-medium text-sm">
								Created
							</th>
						</tr>
					</thead>
					<tbody>
						{subscriptions.map((sub) => (
							<tr className="border-b last:border-0" key={sub.id}>
								<td className="px-4 py-3 text-sm">{sub.userEmail}</td>
								<td className="px-4 py-3 text-sm">{sub.userPhone}</td>
								<td className="px-4 py-3 text-sm capitalize">{sub.tierId}</td>
								<td className="px-4 py-3 text-sm">
									<span
										className={`rounded-full px-2 py-1 text-xs ${STATUS_COLORS[sub.status]}`}
									>
										{sub.status}
									</span>
								</td>
								<td className="px-4 py-3 text-sm">
									{sub.trialEnd
										? new Date(sub.trialEnd).toLocaleDateString()
										: "-"}
								</td>
								<td className="px-4 py-3 text-sm">
									{sub.currentPeriodEnd
										? new Date(sub.currentPeriodEnd).toLocaleDateString()
										: "-"}
								</td>
								<td className="px-4 py-3 text-sm">
									{new Date(sub.createdAt).toLocaleDateString()}
								</td>
							</tr>
						))}
						{subscriptions.length === 0 && !isPending && (
							<tr>
								<td
									className="px-4 py-8 text-center text-muted-foreground"
									colSpan={7}
								>
									No subscriptions found
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>

			<div className="mt-4 text-muted-foreground text-sm">
				Showing {subscriptions.length} of {total} subscriptions
			</div>
		</div>
	);
}
