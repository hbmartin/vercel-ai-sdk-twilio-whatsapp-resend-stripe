"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { setAdminLastPage } from "@/app/admin/actions/set-last-page";

export function AdminLastPageTracker() {
	const pathname = usePathname();

	useEffect(() => {
		if (pathname && pathname !== "/admin") {
			setAdminLastPage(pathname).catch(() => {
				// Best-effort; cookie failure doesn't affect navigation.
			});
		}
	}, [pathname]);

	return null;
}
