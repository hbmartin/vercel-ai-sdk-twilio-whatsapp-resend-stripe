import { Plus } from "lucide-react";

interface InvitesPageHeaderProps {
	showManualCreateButton: boolean;
	onCreateInvite: () => void;
}

export function InvitesPageHeader({
	showManualCreateButton,
	onCreateInvite,
}: InvitesPageHeaderProps) {
	return (
		<div className="mb-6 flex items-center justify-between">
			<div>
				<h1 className="font-bold text-2xl">Membership Invites</h1>
				<p className="text-muted-foreground">
					Manage invite links for membership signup
				</p>
			</div>
			{showManualCreateButton && (
				<button
					className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-primary-foreground"
					onClick={onCreateInvite}
					type="button"
				>
					<Plus className="h-4 w-4" />
					Create Invite
				</button>
			)}
		</div>
	);
}
