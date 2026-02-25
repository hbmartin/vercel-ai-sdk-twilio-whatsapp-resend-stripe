"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import type { NavItem } from "./nav-items";

export function AdminNavLink({
	item,
	isActive,
}: {
	item: NavItem;
	isActive: boolean;
}) {
	return (
		<Link
			className={cn(
				"flex items-center gap-3 rounded-md px-3 py-2 font-medium text-lg transition-colors",
				isActive
					? "bg-primary text-primary-foreground"
					: "text-foreground hover:bg-muted",
			)}
			href={item.href}
			key={item.key}
		>
			<item.icon className="h-5 w-5" strokeWidth={2} />
			{item.label}
		</Link>
	);
}
