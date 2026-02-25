import type { FunnelUser } from "@/modules/users";
import { FunnelUserCard } from "./funnel-user-card";

interface FunnelColumnProps {
	label: string;
	users: FunnelUser[];
}

export function FunnelColumn({ label, users }: FunnelColumnProps) {
	return (
		<div className="flex w-64 shrink-0 flex-col rounded-lg border bg-muted/30">
			<div className="flex items-center justify-between border-b px-3 py-2">
				<span className="font-medium text-sm">{label}</span>
				<span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground text-xs">
					{users.length}
				</span>
			</div>
			<div
				className="flex flex-col gap-2 overflow-y-auto p-2"
				style={{ maxHeight: "70vh" }}
			>
				{users.map((user) => (
					<FunnelUserCard key={user.id} user={user} />
				))}
				{users.length === 0 && (
					<div className="py-4 text-center text-muted-foreground text-xs">
						No users
					</div>
				)}
			</div>
		</div>
	);
}
