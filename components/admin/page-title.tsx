"use client";

import { usePathname } from "next/navigation";
import { NAV_ITEMS } from "./nav-items";

function getPageName(pathname: string): string {
	if (!pathname) {
		return "";
	}
	const match = NAV_ITEMS.find((item) => pathname.startsWith(item.href));
	return match?.label ?? "";
}

export function PageTitle() {
	const pageName = getPageName(usePathname());

	return (
		<span className="font-semibold text-lg tracking-tight">{pageName}</span>
	);
}
