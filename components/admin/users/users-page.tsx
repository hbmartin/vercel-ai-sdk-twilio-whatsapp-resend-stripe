"use client";

import { Plus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { NormalizedEmail } from "@/modules/kernel";
import type { E164PhoneNumber } from "@/modules/kernel/domain";
import type { ExternalServiceId, UserKind } from "@/modules/users";
import type { ListUsersPaginatedResult } from "@/modules/users/application/ports/user-repository";
import { useAdminContext } from "../admin-context";
import { AddUserDialog } from "./add-user-dialog";
import { EditUserDialog } from "./edit-user-dialog";
import { SendTestEmailButton } from "./send-test-email-button";
import { UsersTable, type UsersTableColumn } from "./users-table";

interface UsersPageProps {
	initialData: ListUsersPaginatedResult;
	initialPage: number;
	initialSearch: string | undefined;
}

export function UsersPage({
	initialData,
	initialPage,
	initialSearch,
}: UsersPageProps) {
	const router = useRouter();
	const searchParams = useSearchParams();
	const { canEditUsers } = useAdminContext();

	const [editingUser, setEditingUser] = useState<{
		id: string;
		name: string;
		email: NormalizedEmail;
		phone: E164PhoneNumber;
		kind: UserKind;
		externalSource?: ExternalServiceId;
		externalRef?: string;
	} | null>(null);
	const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);

	const { users, total } = initialData;

	const handleSearch = (value: string) => {
		const params = new URLSearchParams(searchParams.toString());
		if (value) {
			params.set("search", value);
		} else {
			params.delete("search");
		}
		params.set("page", "1");
		router.push(`/admin/managers?${params.toString()}`);
	};

	const handlePageChange = (page: number) => {
		const params = new URLSearchParams(searchParams.toString());
		params.set("page", page.toString());
		router.push(`/admin/managers?${params.toString()}`);
	};

	const handleRowClick = (user: {
		id: string;
		name: string;
		email: NormalizedEmail;
		phone: E164PhoneNumber;
		kind: UserKind;
		externalSource?: ExternalServiceId;
		externalRef?: string;
	}) => {
		if (canEditUsers) {
			setEditingUser(user);
		}
	};

	const columns: UsersTableColumn[] = [
		{ id: "name" },
		{ id: "email" },
		{ id: "phone" },
		{ id: "lastMessageAt" },
	];

	return (
		<div className="space-y-4">
			<UsersTable
				columns={columns}
				headerActions={
					canEditUsers ? (
						<Button onClick={() => setIsAddDialogOpen(true)} type="button">
							<Plus className="mr-2 h-4 w-4" />
							Add User
						</Button>
					) : undefined
				}
				onPageChange={handlePageChange}
				onRowClick={canEditUsers ? handleRowClick : undefined}
				onSearch={handleSearch}
				page={initialPage}
				renderActions={
					canEditUsers
						? (user) => <SendTestEmailButton email={user.email} />
						: undefined
				}
				search={initialSearch}
				total={total}
				users={users}
			/>

			{editingUser && (
				<EditUserDialog
					onClose={() => setEditingUser(null)}
					open={!!editingUser}
					user={editingUser}
				/>
			)}

			<AddUserDialog
				onClose={() => setIsAddDialogOpen(false)}
				open={isAddDialogOpen}
			/>
		</div>
	);
}
