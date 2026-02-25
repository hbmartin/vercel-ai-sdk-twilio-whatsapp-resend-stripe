"use client";

import { useEffect, useState } from "react";
import { AdminNavLink } from "./admin-nav-link";
import { NAV_ITEMS_CACHE_KEY } from "./admin-nav-links";
import { NAV_ITEMS, type NavItemKey } from "./nav-items";

const getKeysFromLocalStorage = (): Set<NavItemKey> => {
	try {
		const cachedKeys = localStorage.getItem(NAV_ITEMS_CACHE_KEY);
		return cachedKeys ? new Set(JSON.parse(cachedKeys)) : new Set();
	} catch {
		return new Set();
	}
};

export function AdminNavLinksCached() {
	const [keySet, setKeySet] = useState<Set<NavItemKey> | undefined>(undefined);

	useEffect(() => {
		setKeySet(getKeysFromLocalStorage());
	}, []);

	if (keySet === undefined) {
		return <p className="text-center text-muted-foreground">...</p>;
	}
	const visibleItems = NAV_ITEMS.filter((item) => keySet.has(item.key));
	return (
		<>
			{visibleItems.map((item) => {
				return <AdminNavLink isActive={false} item={item} key={item.key} />;
			})}
		</>
	);
}
