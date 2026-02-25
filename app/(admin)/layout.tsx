import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminProvider } from "@/components/admin/admin-context";
import { AdminHeader } from "@/components/admin/admin-header";
import { AdminNavLinks } from "@/components/admin/admin-nav-links";
import { AdminNavLinksCached } from "@/components/admin/admin-nav-links-cached";
import { AdminLastPageTracker } from "@/components/admin/admin-shell";
import { NAV_ITEMS } from "@/components/admin/nav-items";
import { resolveAdminPermissions } from "./resolve-admin-permissions";

function SidebarShell({ children }: { children: React.ReactNode }) {
	return (
		<aside
			className="relative flex w-56 flex-col justify-between border-r"
			style={{
				background:
					"linear-gradient(135deg, color-mix(in srgb, var(--muted) 40%, var(--background)) 0%, var(--background) 100%)",
			}}
		>
			<div
				aria-hidden="true"
				className="pointer-events-none absolute inset-0"
				style={{
					backgroundColor: "var(--muted)",
					backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E")`,
					backgroundBlendMode: "multiply",
					opacity: 0.15,
				}}
			/>
			{children}
		</aside>
	);
}

function ContentSkeleton() {
	return (
		<div className="animate-pulse space-y-4">
			<div className="h-8 w-48 rounded bg-muted" />
			<div className="h-4 w-full max-w-md rounded bg-muted" />
			<div className="h-4 w-full max-w-sm rounded bg-muted" />
		</div>
	);
}

async function AdminNavItems() {
	const result = await resolveAdminPermissions();

	if (result.status !== "authenticated" || !result.hasAnyPermission) {
		return null;
	}

	const { availableSections } = result.permissions;
	if (!availableSections) {
		return null;
	}

	const visibleKeys = NAV_ITEMS.filter(
		(item) => availableSections[item.key],
	).map((item) => item.key);

	return <AdminNavLinks visibleKeys={visibleKeys} />;
}

async function SidebarFooter() {
	const result = await resolveAdminPermissions();

	if (result.status !== "authenticated") {
		return null;
	}

	const { userEmail } = result.permissions;
	if (!userEmail) {
		return null;
	}

	return (
		<div className="border-t p-4">
			<p className="truncate text-muted-foreground text-sm">{userEmail}</p>
		</div>
	);
}

async function AdminPermissionsGate({
	children,
}: {
	children: React.ReactNode;
}) {
	const result = await resolveAdminPermissions();

	if (result.status !== "authenticated" || !result.hasAnyPermission) {
		notFound();
	}

	return (
		<AdminProvider initialPermissions={result.permissions}>
			{children}
		</AdminProvider>
	);
}

export default function AdminLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<div className="flex h-screen flex-col">
			<AdminHeader />
			<Suspense>
				<AdminLastPageTracker />
			</Suspense>
			<div className="flex min-h-0 flex-1">
				<SidebarShell>
					<nav className="flex flex-col gap-1 p-4">
						<Suspense fallback={<AdminNavLinksCached />}>
							<AdminNavItems />
						</Suspense>
					</nav>
					<Suspense fallback={null}>
						<SidebarFooter />
					</Suspense>
				</SidebarShell>
				<main className="flex-1 overflow-auto p-6">
					<Suspense fallback={<ContentSkeleton />}>
						<AdminPermissionsGate>{children}</AdminPermissionsGate>
					</Suspense>
				</main>
			</div>
		</div>
	);
}
