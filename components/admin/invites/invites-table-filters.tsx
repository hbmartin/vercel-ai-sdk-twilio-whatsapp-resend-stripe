import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import type { InviteStatus } from "@/modules/memberships/domain";

const INVITE_STATUS_OPTIONS: readonly { value: InviteStatus; label: string }[] =
	[
		{ value: "pre_payment", label: "Pre-Payment" },
		{ value: "payment_link_sending", label: "Payment Link Sending" },
		{ value: "payment_link_sent", label: "Payment Link Sent" },
		{ value: "active", label: "Active" },
		{ value: "expired", label: "Expired" },
		{ value: "revoked", label: "Revoked" },
	] as const;

const ALL_STATUSES_SENTINEL = "__all__";

function parseInviteStatus(value: string): InviteStatus | "" {
	if (value === ALL_STATUSES_SENTINEL) {
		return "";
	}
	const matchingOption = INVITE_STATUS_OPTIONS.find(
		(option) => option.value === value,
	);
	return matchingOption?.value ?? "";
}

interface InvitesTableFiltersProps {
	search: string;
	statusFilter: InviteStatus | "";
	onSearchChange: (value: string) => void;
	onStatusFilterChange: (nextStatus: InviteStatus | "") => void;
}

export function InvitesTableFilters({
	search,
	statusFilter,
	onSearchChange,
	onStatusFilterChange,
}: InvitesTableFiltersProps) {
	return (
		<div className="mb-4 flex gap-4">
			<input
				className="w-full max-w-md rounded-lg border bg-background px-3 py-2"
				onChange={(event) => onSearchChange(event.target.value)}
				placeholder="Search by email or name..."
				type="text"
				value={search}
			/>
			<Select
				onValueChange={(value) =>
					onStatusFilterChange(parseInviteStatus(value))
				}
				value={statusFilter || ALL_STATUSES_SENTINEL}
			>
				<SelectTrigger className="w-1/3">
					<SelectValue placeholder="All Statuses" />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value={ALL_STATUSES_SENTINEL}>All Statuses</SelectItem>
					{INVITE_STATUS_OPTIONS.map((option) => (
						<SelectItem key={option.value} value={option.value}>
							{option.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	);
}
