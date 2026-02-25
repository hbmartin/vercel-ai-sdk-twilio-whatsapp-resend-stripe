"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import type { AdminUserPermissions } from "@/modules/admin/application/ports/admin-permission-repository";
import type { NormalizedEmail } from "@/modules/kernel";
import { asUserId, type E164PhoneNumber } from "@/modules/kernel/domain";
import type { ListUsersPaginatedResult } from "@/modules/users/application/ports/user-repository";
import { UsersTable, type UsersTableColumn } from "../users/users-table";
import { PermissionEditorDialog } from "./permission-editor-dialog";

interface AccessPageProps {
	initialUsers: ListUsersPaginatedResult;
	permissionsData: AdminUserPermissions[];
	initialPage: number;
	initialSearch: string | undefined;
}

export function AccessPage({
	initialUsers,
	permissionsData,
	initialPage,
	initialSearch,
}: AccessPageProps) {
	const router = useRouter();
	const searchParams = useSearchParams();

	const [selectedUser, setSelectedUser] = useState<{
		id: string;
		email: NormalizedEmail;
		phone: E164PhoneNumber;
	} | null>(null);

	const { users, total } = initialUsers;

	const permissionsByUserId = useMemo(
		() =>
			new Map(
				permissionsData.map((up) => [
					up.userId,
					up.permissions.map((p) => p.permissionKey),
				]),
			),
		[permissionsData],
	);

	// Compute permissions for the selected user dynamically so it stays in sync after router.refresh()
	const selectedUserWithPermissions = useMemo(() => {
		if (!selectedUser) {
			return null;
		}
		const permissions =
			permissionsByUserId.get(asUserId(selectedUser.id)) ?? [];
		return { ...selectedUser, permissions };
	}, [selectedUser, permissionsByUserId]);

	const handleSearch = (value: string) => {
		const params = new URLSearchParams(searchParams.toString());
		if (value) {
			params.set("search", value);
		} else {
			params.delete("search");
		}
		params.set("page", "1");
		router.push(`/admin/access?${params.toString()}`);
	};

	const handlePageChange = (page: number) => {
		const params = new URLSearchParams(searchParams.toString());
		params.set("page", page.toString());
		router.push(`/admin/access?${params.toString()}`);
	};

	const handleRowClick = (user: {
		id: string;
		email: NormalizedEmail;
		phone: E164PhoneNumber;
	}) => {
		setSelectedUser(user);
	};

	const getPermissionCount = (userId: string): number =>
		permissionsByUserId.get(asUserId(userId))?.length ?? 0;

	const columns: UsersTableColumn[] = [
		{ id: "name" },
		{ id: "email" },
		{ id: "phone" },
		{
			id: "custom",
			label: "Permissions",
			render: (user) => {
				const count = getPermissionCount(user.id);
				return count > 0 ? count : "—";
			},
		},
	];

	return (
		<div className="space-y-4">
			<UsersTable
				columns={columns}
				kindFilter={{ value: "internal" }}
				onPageChange={handlePageChange}
				onRowClick={handleRowClick}
				onSearch={handleSearch}
				page={initialPage}
				search={initialSearch}
				total={total}
				users={users}
			/>

			{selectedUserWithPermissions && (
				<PermissionEditorDialog
					onClose={() => setSelectedUser(null)}
					open
					user={selectedUserWithPermissions}
				/>
			)}
		</div>
	);
}
