import { Fragment, useEffect, useRef } from "react";
import { toExternalUserIdentity } from "@/app/admin/actions/invites/list-external-users-helpers";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { ADMIN_PAGE_SIZE } from "@/modules/admin/domain";
import type {
	ExternalUserAuthorityUser,
	FilterListOptions,
} from "@/modules/external-users";
import { EnrichedProfileDetailCard } from "./enriched-profile-detail-card";
import type {
	EnrichedProfileDetailEntry,
	ExternalStatusId,
	ExternalUsersPaginationState,
} from "./invites-types";

const SKELETON_KEYS = Array.from(
	{ length: ADMIN_PAGE_SIZE },
	(_, i) => `skeleton-${i}`,
);

interface ExternalUsersSectionProps {
	canWriteInvites: boolean;
	creatingExternalUserIds: Set<string>;
	expandedExternalUserId: string | undefined;
	externalUserDetail: Record<string, EnrichedProfileDetailEntry>;
	externalStatusFilter: ExternalStatusId | undefined;
	externalUserSearch: string;
	externalUsers: ExternalUserAuthorityUser[];
	filterListOptions: FilterListOptions | undefined;
	formatPhone: (phone: ExternalUserAuthorityUser["phone"]) => string;
	invitedExternalUserIds: ReadonlySet<string>;
	onCreateInviteForExternalUser: (
		externalUser: ExternalUserAuthorityUser,
	) => void;
	onHoverExternalUser: (externalUser: ExternalUserAuthorityUser) => void;
	onExternalStatusFilterChange: (
		nextStatusId: ExternalStatusId | undefined,
	) => void;
	onSimulateOnboarding: (externalUser: ExternalUserAuthorityUser) => void;
	onToggleExternalUser: (externalUser: ExternalUserAuthorityUser) => void;
	onExternalUserSearchChange: (nextValue: string) => void;
	onLoadMore: () => void;
	onRetry: () => void;
	paginationState: ExternalUsersPaginationState;
}

interface ExternalUsersTableRowProps {
	canWriteInvites: boolean;
	creatingExternalUserIds: Set<string>;
	isExpanded: boolean;
	detailEntry: EnrichedProfileDetailEntry | undefined;
	externalUser: ExternalUserAuthorityUser;
	externalUserId: string;
	formatPhone: (phone: ExternalUserAuthorityUser["phone"]) => string;
	invitedExternalUserIds: ReadonlySet<string>;
	onCreateInviteForExternalUser: (
		externalUser: ExternalUserAuthorityUser,
	) => void;
	onHoverExternalUser: (externalUser: ExternalUserAuthorityUser) => void;
	onSimulateOnboarding: (externalUser: ExternalUserAuthorityUser) => void;
	onToggleExternalUser: (externalUser: ExternalUserAuthorityUser) => void;
}

function ExternalUsersTableRow({
	canWriteInvites,
	creatingExternalUserIds,
	isExpanded,
	detailEntry,
	externalUser,
	externalUserId,
	formatPhone,
	invitedExternalUserIds,
	onCreateInviteForExternalUser,
	onHoverExternalUser,
	onSimulateOnboarding,
	onToggleExternalUser,
}: ExternalUsersTableRowProps) {
	return (
		<Fragment key={externalUserId}>
			<tr
				className="cursor-pointer border-b last:border-0"
				data-expanded={isExpanded}
				onClick={() => onToggleExternalUser(externalUser)}
				onMouseEnter={() => onHoverExternalUser(externalUser)}
			>
				<td className="truncate px-4 py-3 text-sm">{externalUser.name}</td>
				<td className="truncate px-4 py-3 text-sm">{externalUser.email}</td>
				<td className="truncate px-4 py-3 text-sm">
					{formatPhone(externalUser.phone)}
				</td>
				<td className="truncate px-4 py-3 text-sm">
					{externalUser.externalRef}
				</td>
				<td className="px-4 py-3 text-right">
					{canWriteInvites ? (
						<div className="flex items-center justify-end gap-2">
							<button
								className="rounded-lg border px-3 py-1.5 text-sm hover:bg-muted"
								onClick={(event) => {
									event.stopPropagation();
									onSimulateOnboarding(externalUser);
								}}
								type="button"
							>
								Simulate
							</button>
							{invitedExternalUserIds.has(externalUserId) ? (
								<span className="text-muted-foreground text-sm">Invited!</span>
							) : (
								<button
									className="rounded-lg bg-primary px-3 py-1.5 text-primary-foreground text-sm disabled:cursor-not-allowed disabled:opacity-50"
									disabled={creatingExternalUserIds.has(externalUserId)}
									onClick={(event) => {
										event.stopPropagation();
										onCreateInviteForExternalUser(externalUser);
									}}
									type="button"
								>
									{creatingExternalUserIds.has(externalUserId)
										? "Creating..."
										: "Send Invite"}
								</button>
							)}
						</div>
					) : (
						<span className="text-muted-foreground text-sm">-</span>
					)}
				</td>
			</tr>
			{isExpanded && (
				<tr>
					<td className="p-4" colSpan={5}>
						<EnrichedProfileDetailCard entry={detailEntry} />
					</td>
				</tr>
			)}
		</Fragment>
	);
}

export function ExternalUsersSection({
	canWriteInvites,
	creatingExternalUserIds,
	expandedExternalUserId,
	externalUserDetail,
	externalStatusFilter,
	externalUserSearch,
	externalUsers,
	filterListOptions,
	formatPhone,
	invitedExternalUserIds,
	onCreateInviteForExternalUser,
	onHoverExternalUser,
	onExternalStatusFilterChange,
	onSimulateOnboarding,
	onToggleExternalUser,
	onExternalUserSearchChange,
	onLoadMore,
	onRetry,
	paginationState,
}: ExternalUsersSectionProps) {
	const isLoading = paginationState.status === "loading";
	const hasMore = paginationState.status === "idle-has-more";
	const awaitingStatusSelection =
		filterListOptions !== undefined &&
		filterListOptions.statuses.length > 0 &&
		externalStatusFilter === undefined;
	const error =
		paginationState.status === "error" ? paginationState.message : null;
	const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		const sentinel = loadMoreSentinelRef.current;
		if (!(sentinel && hasMore) || isLoading) {
			return;
		}

		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					onLoadMore();
				}
			},
			{
				rootMargin: "200px 0px",
			},
		);
		observer.observe(sentinel);

		return () => {
			observer.disconnect();
		};
	}, [hasMore, isLoading, onLoadMore]);

	return (
		<div className="mb-6 space-y-4">
			<div className="flex flex-wrap items-center gap-4">
				<input
					className="w-1/3 max-w-md rounded-lg border bg-background px-3 py-2"
					onChange={(event) => onExternalUserSearchChange(event.target.value)}
					placeholder="Search by name, email, or phone..."
					type="text"
					value={externalUserSearch}
				/>
				{filterListOptions && filterListOptions.statuses.length > 0 && (
					<Select
						onValueChange={(selectedId) => {
							const nextStatusId = filterListOptions.statuses.find(
								(status) => status.id === selectedId,
							)?.id;
							onExternalStatusFilterChange(nextStatusId);
						}}
						value={externalStatusFilter}
					>
						<SelectTrigger className="w-1/3">
							<SelectValue placeholder="Select Status" />
						</SelectTrigger>
						<SelectContent>
							{filterListOptions.statuses.map((status) => (
								<SelectItem key={status.id} value={status.id}>
									{status.title}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				)}
			</div>

			{error ? (
				<div className="rounded-lg bg-red-500/20 p-3 text-red-400">
					<div className="flex items-center justify-between gap-4">
						<span>{error}</span>
						<button
							className="rounded border border-red-400 px-3 py-1 text-sm hover:bg-red-500/20"
							onClick={onRetry}
							type="button"
						>
							Retry
						</button>
					</div>
				</div>
			) : (
				<>
					<div className="rounded-lg border">
						<table className="w-full table-fixed">
							<thead className="border-b bg-muted/50">
								<tr>
									<th className="w-[20%] px-4 py-3 text-left font-medium text-sm">
										Name
									</th>
									<th className="w-[25%] px-4 py-3 text-left font-medium text-sm">
										Email
									</th>
									<th className="w-[15%] px-4 py-3 text-left font-medium text-sm">
										Phone
									</th>
									<th className="w-[15%] px-4 py-3 text-left font-medium text-sm">
										External Ref
									</th>
									<th className="w-[25%] px-6 py-3 text-right font-medium text-sm">
										Actions
									</th>
								</tr>
							</thead>
							<tbody>
								{isLoading &&
									externalUsers.length === 0 &&
									!awaitingStatusSelection &&
									SKELETON_KEYS.map((key) => (
										<tr className="border-b last:border-0" key={key}>
											<td className="px-4 py-3">
												<div className="h-4 w-28 animate-pulse rounded bg-muted" />
											</td>
											<td className="px-4 py-3">
												<div className="h-4 w-40 animate-pulse rounded bg-muted" />
											</td>
											<td className="px-4 py-3">
												<div className="h-4 w-24 animate-pulse rounded bg-muted" />
											</td>
											<td className="px-4 py-3">
												<div className="h-4 w-20 animate-pulse rounded bg-muted" />
											</td>
											<td className="px-4 py-3 text-right">
												<div className="ml-auto h-7 w-20 animate-pulse rounded bg-muted" />
											</td>
										</tr>
									))}
								{externalUsers.map((externalUser) => {
									const externalUserId = toExternalUserIdentity(externalUser);
									return (
										<ExternalUsersTableRow
											canWriteInvites={canWriteInvites}
											creatingExternalUserIds={creatingExternalUserIds}
											detailEntry={externalUserDetail[externalUserId]}
											externalUser={externalUser}
											externalUserId={externalUserId}
											formatPhone={formatPhone}
											invitedExternalUserIds={invitedExternalUserIds}
											isExpanded={expandedExternalUserId === externalUserId}
											key={externalUserId}
											onCreateInviteForExternalUser={
												onCreateInviteForExternalUser
											}
											onHoverExternalUser={onHoverExternalUser}
											onSimulateOnboarding={onSimulateOnboarding}
											onToggleExternalUser={onToggleExternalUser}
										/>
									);
								})}
								{externalUsers.length === 0 &&
									(!isLoading || awaitingStatusSelection) && (
										<tr>
											<td
												className="px-4 py-8 text-center text-muted-foreground"
												colSpan={5}
											>
												{awaitingStatusSelection
													? "Select a status from the dropdown above"
													: "No external users found"}
											</td>
										</tr>
									)}
							</tbody>
						</table>
					</div>

					<div className="py-2 text-center">
						{isLoading && externalUsers.length > 0 && (
							<span className="text-muted-foreground text-sm">
								Loading more...
							</span>
						)}
						<div aria-hidden className="h-1 w-full" ref={loadMoreSentinelRef} />
					</div>
				</>
			)}
		</div>
	);
}
