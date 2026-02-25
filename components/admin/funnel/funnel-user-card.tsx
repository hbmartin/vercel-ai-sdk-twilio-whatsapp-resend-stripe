import type { FunnelUser } from "@/modules/users";
import { formatRelativeTime } from "./format-relative-time";

interface FunnelUserCardProps {
	user: FunnelUser;
}

export function FunnelUserCard({ user }: FunnelUserCardProps) {
	const now = new Date();

	return (
		<div className="rounded-md border bg-background p-2 text-xs">
			<div className="truncate font-medium">{user.name}</div>
			<div className="truncate text-muted-foreground">{user.email}</div>
			<div className="truncate text-muted-foreground">{user.phone}</div>
			{user.lastMessageAt && (
				<div className="mt-1 text-muted-foreground">
					Last message {formatRelativeTime(user.lastMessageAt, now)}
				</div>
			)}
		</div>
	);
}
