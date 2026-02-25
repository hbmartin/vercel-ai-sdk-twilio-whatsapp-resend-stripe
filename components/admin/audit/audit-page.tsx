"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { GetAuditLogResult } from "@/modules/admin/application/ports/admin-audit-repository";
import { ADMIN_PAGE_SIZE, PERMISSION_KEYS } from "@/modules/admin/domain";
import { formatRelativeTime } from "@/modules/kernel/time/format-relative-time";
import { PaginationControls } from "../pagination-controls";

interface AuditPageProps {
	initialData: GetAuditLogResult;
	initialPage: number;
	initialFilters: {
		action?: string;
		userId?: string;
		permissionKey?: string;
	};
}

const PERMISSION_LABELS: Record<string, string> = {
	[PERMISSION_KEYS.USERS_READ]: "View Users",
	[PERMISSION_KEYS.USERS_WRITE]: "Edit Users",
	[PERMISSION_KEYS.ACCESS_READ]: "View Access Control",
	[PERMISSION_KEYS.ACCESS_WRITE]: "Grant / Revoke Permissions",
	[PERMISSION_KEYS.AUDIT_READ]: "View Audit Log",
	[PERMISSION_KEYS.EVENTS_READ]: "View Events",
	[PERMISSION_KEYS.EVENTS_WRITE]: "Manage Events",
};

const ALL_PERMISSIONS = Object.values(PERMISSION_KEYS);

export function AuditPage({
	initialData,
	initialPage,
	initialFilters,
}: AuditPageProps) {
	const router = useRouter();
	const searchParams = useSearchParams();

	const { entries, total } = initialData;
	const totalPages = Math.ceil(total / ADMIN_PAGE_SIZE);

	const uniqueUsers = Array.from(
		new Map(entries.map((e) => [e.targetUserId, e.targetUserEmail])).entries(),
	);

	const updateFilter = (key: string, value: string | null) => {
		const params = new URLSearchParams(searchParams.toString());
		if (value && value !== "all") {
			params.set(key, value);
		} else {
			params.delete(key);
		}
		params.set("page", "1");
		router.push(`/admin/audit?${params.toString()}`);
	};

	const handlePageChange = (page: number) => {
		const params = new URLSearchParams(searchParams.toString());
		params.set("page", page.toString());
		router.push(`/admin/audit?${params.toString()}`);
	};

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center gap-4">
				<Select
					onValueChange={(value) => updateFilter("action", value)}
					value={initialFilters.action || "all"}
				>
					<SelectTrigger className="w-40">
						<SelectValue placeholder="Action" />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">All Actions</SelectItem>
						<SelectItem value="grant">Granted</SelectItem>
						<SelectItem value="revoke">Revoked</SelectItem>
					</SelectContent>
				</Select>

				<Select
					onValueChange={(value) => updateFilter("userId", value)}
					value={initialFilters.userId || "all"}
				>
					<SelectTrigger className="w-48">
						<SelectValue placeholder="User" />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">All Users</SelectItem>
						{uniqueUsers.map(([id, email]) => (
							<SelectItem key={id} value={id}>
								{email}
							</SelectItem>
						))}
					</SelectContent>
				</Select>

				<Select
					onValueChange={(value) => updateFilter("permissionKey", value)}
					value={initialFilters.permissionKey || "all"}
				>
					<SelectTrigger className="w-56">
						<SelectValue placeholder="Permission" />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">All Permissions</SelectItem>
						{ALL_PERMISSIONS.map((perm) => (
							<SelectItem key={perm} value={perm}>
								{PERMISSION_LABELS[perm]}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>

			{entries.length === 0 ? (
				<div className="rounded-md border p-8 text-center text-muted-foreground">
					{initialFilters.action ||
					initialFilters.userId ||
					initialFilters.permissionKey
						? "No entries match the selected filters"
						: "No permission changes yet"}
				</div>
			) : (
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>Action</TableHead>
							<TableHead>User</TableHead>
							<TableHead>Permission</TableHead>
							<TableHead>When</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{entries.map((entry) => (
							<TableRow key={entry.id}>
								<TableCell>
									<div>
										<Badge
											variant={
												entry.action === "grant" ? "default" : "destructive"
											}
										>
											{entry.action === "grant" ? "Granted" : "Revoked"}
										</Badge>
										{entry.actorUserEmail && (
											<p className="mt-1 text-muted-foreground text-xs">
												by {entry.actorUserEmail}
											</p>
										)}
									</div>
								</TableCell>
								<TableCell>{entry.targetUserEmail}</TableCell>
								<TableCell>
									{PERMISSION_LABELS[entry.permissionKey] ||
										entry.permissionKey}
								</TableCell>
								<TableCell>{formatRelativeTime(entry.timestamp)}</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			)}

			<PaginationControls
				onPageChange={handlePageChange}
				page={initialPage}
				totalPages={totalPages}
			/>
		</div>
	);
}
