import { Copy, XCircle } from "lucide-react";
import { isPendingPaymentUserStatus } from "@/modules/kernel/domain";
import { EnrichedProfileDetailCard } from "./enriched-profile-detail-card";
import { resolveInviteDisplayStatus } from "./invite-status-resolver";
import { formatInvitePhone } from "./invites-format";
import type {
	EnrichedProfileDetailEntry,
	InviteWithDisplayToken,
} from "./invites-types";

interface InvitesTableRowProps {
	canWriteInvites: boolean;
	invite: InviteWithDisplayToken;
	isExpanded: boolean;
	detailEntry: EnrichedProfileDetailEntry | undefined;
	onCopyLink: (token: NonNullable<InviteWithDisplayToken["token"]>) => void;
	onRevoke: (inviteId: InviteWithDisplayToken["id"]) => void;
	onToggle: (invite: InviteWithDisplayToken) => void;
	onHover: (invite: InviteWithDisplayToken) => void;
}

export function InvitesTableRow({
	canWriteInvites,
	invite,
	isExpanded,
	detailEntry,
	onCopyLink,
	onRevoke,
	onToggle,
	onHover,
}: InvitesTableRowProps) {
	const token = invite.token;
	const isPendingPayment = isPendingPaymentUserStatus(invite.status);
	const displayStatus = resolveInviteDisplayStatus(invite);

	return (
		<>
			<tr
				className="cursor-pointer border-b last:border-0"
				data-expanded={isExpanded}
				onClick={() => onToggle(invite)}
				onMouseEnter={() => onHover(invite)}
			>
				<td className="truncate px-4 py-3 text-sm">{invite.email}</td>
				<td className="truncate px-4 py-3 text-sm">{invite.name}</td>
				<td className="truncate px-4 py-3 text-sm">
					{formatInvitePhone(invite.phone)}
				</td>
				<td className="px-4 py-3 text-sm">
					<span
						className={`rounded-full px-2 py-1 text-xs ${displayStatus.className}`}
					>
						{displayStatus.label}
					</span>
				</td>
				<td className="px-4 py-3 text-sm">
					{new Date(invite.createdAt).toLocaleDateString()}
				</td>
				<td className="px-4 py-3 text-sm">
					{invite.expiresAt
						? new Date(invite.expiresAt).toLocaleDateString()
						: "-"}
				</td>
				<td className="px-6 py-3 text-right">
					<div className="flex justify-end gap-2">
						{isPendingPayment && (
							<>
								{token !== null && (
									<button
										className="rounded p-1 hover:bg-muted"
										onClick={(event) => {
											event.stopPropagation();
											onCopyLink(token);
										}}
										title="Copy invite link"
										type="button"
									>
										<Copy className="h-4 w-4" />
									</button>
								)}
								{canWriteInvites && (
									<button
										className="rounded p-1 text-red-400 hover:bg-red-500/20"
										onClick={(event) => {
											event.stopPropagation();
											onRevoke(invite.id);
										}}
										title="Revoke invite"
										type="button"
									>
										<XCircle className="h-4 w-4" />
									</button>
								)}
							</>
						)}
					</div>
				</td>
			</tr>
			{isExpanded && (
				<tr>
					<td className="p-4" colSpan={7}>
						<EnrichedProfileDetailCard entry={detailEntry} />
					</td>
				</tr>
			)}
		</>
	);
}
