import { ADMIN_PAGE_SIZE } from "@/modules/admin/domain";
import { InvitesTableRow } from "./invites-table-row";
import type {
	EnrichedProfileDetailEntry,
	InviteWithDisplayToken,
} from "./invites-types";

const SKELETON_KEYS = Array.from(
	{ length: ADMIN_PAGE_SIZE },
	(_, i) => `skeleton-${i}`,
);

interface InvitesTableProps {
	canWriteInvites: boolean;
	invites: InviteWithDisplayToken[];
	isPending: boolean;
	expandedInviteId: string | undefined;
	inviteDetail: Record<string, EnrichedProfileDetailEntry>;
	onCopyLink: (token: NonNullable<InviteWithDisplayToken["token"]>) => void;
	onRevoke: (inviteId: InviteWithDisplayToken["id"]) => void;
	onToggle: (invite: InviteWithDisplayToken) => void;
	onHover: (invite: InviteWithDisplayToken) => void;
}

export function InvitesTable({
	canWriteInvites,
	invites,
	isPending,
	expandedInviteId,
	inviteDetail,
	onCopyLink,
	onRevoke,
	onToggle,
	onHover,
}: InvitesTableProps) {
	return (
		<div className="rounded-lg border">
			<table className="w-full table-fixed">
				<thead className="border-b bg-muted/50">
					<tr>
						<th className="w-[20%] px-4 py-3 text-left font-medium text-sm">
							Email
						</th>
						<th className="w-[16%] px-4 py-3 text-left font-medium text-sm">
							Name
						</th>
						<th className="w-[15%] px-4 py-3 text-left font-medium text-sm">
							Phone
						</th>
						<th className="w-[15%] px-4 py-3 text-left font-medium text-sm">
							Status
						</th>
						<th className="w-[12%] px-4 py-3 text-left font-medium text-sm">
							Created
						</th>
						<th className="w-[12%] px-4 py-3 text-left font-medium text-sm">
							Expires
						</th>
						<th className="w-[10%] px-6 py-3 text-right font-medium text-sm">
							Actions
						</th>
					</tr>
				</thead>
				<tbody>
					{isPending &&
						invites.length === 0 &&
						SKELETON_KEYS.map((key) => (
							<tr className="border-b last:border-0" key={key}>
								<td className="px-4 py-3">
									<div className="h-4 w-40 animate-pulse rounded bg-muted" />
								</td>
								<td className="px-4 py-3">
									<div className="h-4 w-28 animate-pulse rounded bg-muted" />
								</td>
								<td className="px-4 py-3">
									<div className="h-4 w-24 animate-pulse rounded bg-muted" />
								</td>
								<td className="px-4 py-3">
									<div className="h-5 w-16 animate-pulse rounded-full bg-muted" />
								</td>
								<td className="px-4 py-3">
									<div className="h-4 w-20 animate-pulse rounded bg-muted" />
								</td>
								<td className="px-4 py-3">
									<div className="h-4 w-20 animate-pulse rounded bg-muted" />
								</td>
								<td className="px-4 py-3 text-right">
									<div className="ml-auto h-6 w-6 animate-pulse rounded bg-muted" />
								</td>
							</tr>
						))}
					{invites.map((invite) => {
						return (
							<InvitesTableRow
								canWriteInvites={canWriteInvites}
								detailEntry={inviteDetail[invite.id]}
								invite={invite}
								isExpanded={expandedInviteId === invite.id}
								key={invite.id}
								onCopyLink={onCopyLink}
								onHover={onHover}
								onRevoke={onRevoke}
								onToggle={onToggle}
							/>
						);
					})}
					{invites.length === 0 && !isPending && (
						<tr>
							<td
								className="px-4 py-8 text-center text-muted-foreground"
								colSpan={7}
							>
								No invites found
							</td>
						</tr>
					)}
				</tbody>
			</table>
		</div>
	);
}
