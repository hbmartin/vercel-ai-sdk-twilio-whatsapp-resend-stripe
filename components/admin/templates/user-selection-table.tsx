"use client";

import { useMemo, useState } from "react";
import type { UserForTemplateSend } from "@/app/admin/actions/templates";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { UserId } from "@/modules/users";

interface UserSelectionTableProps {
	users: UserForTemplateSend[];
	selectedIds: Set<UserId>;
	onSelectionChange: (ids: Set<UserId>) => void;
	disabled?: boolean;
}

export function UserSelectionTable({
	users,
	selectedIds,
	onSelectionChange,
	disabled = false,
}: UserSelectionTableProps) {
	const [searchQuery, setSearchQuery] = useState("");

	const filteredUsers = useMemo(() => {
		if (!searchQuery.trim()) {
			return users;
		}
		const query = searchQuery.toLowerCase();
		return users.filter(
			(user) =>
				user.email.toLowerCase().includes(query) || user.phone.includes(query),
		);
	}, [users, searchQuery]);

	const handleSelectAll = (checked: boolean) => {
		const newSelectedIds = new Set(selectedIds);

		if (checked) {
			for (const user of filteredUsers) {
				newSelectedIds.add(user.id);
			}
		} else {
			for (const user of filteredUsers) {
				newSelectedIds.delete(user.id);
			}
		}
		onSelectionChange(newSelectedIds);
	};

	const handleSelectUser = (userId: UserId, checked: boolean) => {
		const newIds = new Set(selectedIds);
		if (checked) {
			newIds.add(userId);
		} else {
			newIds.delete(userId);
		}
		onSelectionChange(newIds);
	};

	const allFilteredSelected =
		filteredUsers.length > 0 &&
		filteredUsers.every((u) => selectedIds.has(u.id));
	const someFilteredSelected =
		filteredUsers.some((u) => selectedIds.has(u.id)) && !allFilteredSelected;

	return (
		<div className="space-y-3">
			<div className="flex items-center justify-between gap-4">
				<Input
					className="max-w-sm"
					disabled={disabled}
					onChange={(e) => setSearchQuery(e.target.value)}
					placeholder="Search by email or phone..."
					value={searchQuery}
				/>
				<span className="text-muted-foreground text-sm">
					{selectedIds.size} of {users.length} selected
				</span>
			</div>

			<div className="max-h-[300px] overflow-y-auto rounded-md border">
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead className="w-[50px]">
								<Checkbox
									checked={
										allFilteredSelected
											? true
											: someFilteredSelected
												? "indeterminate"
												: false
									}
									disabled={disabled || filteredUsers.length === 0}
									onCheckedChange={handleSelectAll}
								/>
							</TableHead>
							<TableHead>Email</TableHead>
							<TableHead>Phone</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{filteredUsers.length === 0 ? (
							<TableRow>
								<TableCell
									className="text-center text-muted-foreground"
									colSpan={3}
								>
									{searchQuery
										? "No users match your search"
										: "No users found"}
								</TableCell>
							</TableRow>
						) : (
							filteredUsers.map((user) => (
								<TableRow key={user.id}>
									<TableCell>
										<Checkbox
											checked={selectedIds.has(user.id)}
											disabled={disabled}
											onCheckedChange={(checked) =>
												handleSelectUser(user.id, checked === true)
											}
										/>
									</TableCell>
									<TableCell className="font-medium">{user.email}</TableCell>
									<TableCell className="text-muted-foreground">
										{user.phone}
									</TableCell>
								</TableRow>
							))
						)}
					</TableBody>
				</Table>
			</div>
		</div>
	);
}
