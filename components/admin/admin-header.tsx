import { Suspense } from "react";
import { brandName } from "@/modules/branding/config/shared";
import { PageTitle } from "./page-title";
import { ThemeToggle } from "./theme-toggle";

export function AdminHeader() {
	return (
		<header className="sticky top-0 z-50 flex items-center justify-between gap-2 border-b bg-background px-6 py-1.5 font-serif">
			<h1
				className="bg-clip-text font-semibold text-lg text-transparent tracking-tight"
				style={{
					backgroundImage:
						"linear-gradient(180deg, #d4b896 0%, #c9a86c 25%, #b8965a 50%, #a07d4a 75%, #8a6a3e 100%)",
				}}
			>
				{brandName ? `${brandName} Admin` : "Admin"}
			</h1>
			<Suspense
				fallback={<span className="font-semibold text-lg tracking-tight" />}
			>
				<PageTitle />
			</Suspense>
			<Suspense fallback={<div className="size-4" />}>
				<ThemeToggle />
			</Suspense>
		</header>
	);
}
