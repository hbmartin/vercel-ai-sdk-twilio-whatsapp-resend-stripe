"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { AdminNavLink } from "./admin-nav-link";
import { NAV_ITEMS, type NavItemKey } from "./nav-items";

export const NAV_ITEMS_CACHE_KEY = "admin-navItems-visibleKeys";

export function AdminNavLinks({ visibleKeys }: { visibleKeys: NavItemKey[] }) {
	const pathname = usePathname();
	const keySet: Set<NavItemKey> = new Set(visibleKeys);
	const visibleItems = NAV_ITEMS.filter((item) => keySet.has(item.key));
	useEffect(() => {
		try {
			localStorage.setItem(NAV_ITEMS_CACHE_KEY, JSON.stringify(visibleKeys));
		} catch (error) {
			console.error("Failed to save nav items to local storage", error);
		}
	}, [visibleKeys]);

	return (
		<>
			{visibleItems.map((item) => {
				return (
					<AdminNavLink
						isActive={pathname.startsWith(item.href)}
						item={item}
						key={item.key}
					/>
				);
			})}
		</>
	);
}
