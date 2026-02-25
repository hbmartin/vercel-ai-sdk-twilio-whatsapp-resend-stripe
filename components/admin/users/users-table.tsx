"use client";

import { ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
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
import { ADMIN_PAGE_SIZE } from "@/modules/admin/domain";
import { formatRelativeTime } from "@/modules/kernel/time/format-relative-time";
import type { UserKind, UserWithLastMessage } from "@/modules/users";
import { PaginationControls } from "../pagination-controls";
import { SearchInput } from "../search-input";

export type UserKindFilter = UserKind | "both";

export type UsersTableColumn =
	| { id: "name"; label?: string; className?: string }
	| { id: "email"; label?: string; className?: string }
	| { id: "phone"; label?: string; className?: string }
	| { id: "lastMessageAt"; label?: string; className?: string }
	| { id: "kind"; label?: string; className?: string }
	| { id: "externalSource"; label?: string; className?: string }
	| {
			id: "custom";
			label: string;
			className?: string;
			render: (user: UserWithLastMessage) => ReactNode;
	  };

interface UsersTableProps {
	users: UserWithLastMessage[];
	total: number;
	page: number;
	search?: string | undefined;
	onSearch: (value: string) => void;
	onPageChange: (page: number) => void;
	columns: UsersTableColumn[];
	onRowClick?: ((user: UserWithLastMessage) => void) | undefined;
	renderActions?: ((user: UserWithLastMessage) => ReactNode) | undefined;
	headerActions?: ReactNode | undefined;
	searchPlaceholder?: string | undefined;
	kindFilter?:
		| {
				value: UserKindFilter;
				onChange?: (value: UserKindFilter) => void;
		  }
		| undefined;
	selection?:
		| {
				selectedIds: Set<string>;
				onSelectionChange: (ids: Set<string>) => void;
				disabled?: boolean;
				maxSelected?: number;
		  }
		| undefined;
	emptyState?:
		| {
				emptyMessage: string;
				noResultsMessage: (search: string) => string;
		  }
		| undefined;
}

const DEFAULT_EMPTY_STATE = {
	emptyMessage: "No users found",
	noResultsMessage: (search: string) => `No users match '${search}'`,
};

const DEFAULT_COLUMN_LABELS: Record<
	Exclude<UsersTableColumn["id"], "custom">,
	string
> = {
	name: "Name",
	email: "Email",
	phone: "Phone",
	lastMessageAt: "Last Message",
	kind: "Kind",
	externalSource: "External Source",
};

interface RowClickProps {
	className: string;
	role: "button";
	tabIndex: number;
	onKeyDown: (event: React.KeyboardEvent, user: UserWithLastMessage) => void;
}

function getColumnLabel(column: UsersTableColumn): string {
	if (column.id === "custom") {
		return column.label;
	}
	return column.label ?? DEFAULT_COLUMN_LABELS[column.id];
}

function createRowClickProps(
	onRowClick?: (user: UserWithLastMessage) => void,
): RowClickProps | undefined {
	if (!onRowClick) {
		return undefined;
	}
	return {
		className:
			"cursor-pointer focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
		role: "button",
		tabIndex: 0,
		onKeyDown: (event: React.KeyboardEvent, user: UserWithLastMessage) => {
			if (event.key === "Enter" || event.key === " ") {
				event.preventDefault();
				onRowClick(user);
			}
		},
	};
}

function renderColumnCell(
	column: UsersTableColumn,
	user: UserWithLastMessage,
): React.ReactNode {
	switch (column.id) {
		case "name":
			return (
				<div className="flex items-center gap-2">
					<span className="font-medium">{user.name}</span>
					{user.isTotpEnabled && (
						<ShieldCheck
							aria-label="TOTP enrolled"
							className="h-4 w-4 text-muted-foreground"
						/>
					)}
				</div>
			);
		case "email":
			return user.email;
		case "phone":
			return user.phone;
		case "lastMessageAt":
			return formatRelativeTime(user.lastMessageAt);
		case "kind":
			return user.kind === "external" ? "External" : "Internal";
		case "externalSource":
			return user.kind === "external" ? user.externalSource : "—";
		case "custom":
			return column.render(user);
		default: {
			const exhaustive: never = column;
			return exhaustive;
		}
	}
}

interface UsersTableRowProps {
	user: UserWithLastMessage;
	columns: UsersTableColumn[];
	rowClickProps?: RowClickProps | undefined;
	onRowClick?: ((user: UserWithLastMessage) => void) | undefined;
	selection?: UsersTableProps["selection"] | undefined;
	renderActions?: UsersTableProps["renderActions"] | undefined;
}

function UsersTableRow({
	user,
	columns,
	rowClickProps,
	onRowClick,
	selection,
	renderActions,
}: UsersTableRowProps) {
	const isSelected = selection?.selectedIds?.has(user.id) ?? false;
	const selectionDisabled =
		selection?.disabled ||
		(!isSelected &&
			selection?.maxSelected !== undefined &&
			selection.selectedIds.size >= selection.maxSelected);

	const handleRowClick = onRowClick ? () => onRowClick(user) : undefined;
	const handleRowKeyDown = rowClickProps
		? (event: React.KeyboardEvent) => rowClickProps.onKeyDown(event, user)
		: undefined;

	const toggleSelection = (checked: boolean) => {
		if (!selection) {
			return;
		}
		const next = new Set(selection.selectedIds);
		if (checked) {
			if (selection.maxSelected && next.size >= selection.maxSelected) {
				return;
			}
			next.add(user.id);
		} else {
			next.delete(user.id);
		}
		selection.onSelectionChange(next);
	};

	return (
		<TableRow
			className={rowClickProps?.className ?? ""}
			key={user.id}
			onClick={handleRowClick}
			onKeyDown={handleRowKeyDown}
			role={rowClickProps?.role}
			tabIndex={rowClickProps?.tabIndex}
		>
			{selection && (
				<TableCell onClick={(event) => event.stopPropagation()}>
					<Checkbox
						checked={isSelected}
						disabled={selectionDisabled}
						onCheckedChange={(checked) => toggleSelection(checked === true)}
					/>
				</TableCell>
			)}
			{columns.map((column) => (
				<TableCell key={`${user.id}-${column.id}`}>
					{renderColumnCell(column, user)}
				</TableCell>
			))}
			{renderActions && (
				<TableCell onClick={(event) => event.stopPropagation()}>
					{renderActions(user)}
				</TableCell>
			)}
		</TableRow>
	);
}

export function UsersTable({
	users,
	total,
	page,
	search,
	onSearch,
	onPageChange,
	columns,
	onRowClick,
	renderActions,
	headerActions,
	searchPlaceholder = "Search by name, email, or phone...",
	kindFilter,
	selection,
	emptyState = DEFAULT_EMPTY_STATE,
}: UsersTableProps) {
	const totalPages = Math.ceil(total / ADMIN_PAGE_SIZE);
	const rowClickProps = createRowClickProps(onRowClick);

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-4">
				<div className="flex flex-wrap items-center gap-3">
					<SearchInput
						initialValue={search}
						onSearch={onSearch}
						placeholder={searchPlaceholder}
					/>
					{kindFilter?.onChange && (
						<Select
							onValueChange={(value: UserKindFilter) => {
								kindFilter.onChange?.(value);
							}}
							value={kindFilter.value}
						>
							<SelectTrigger className="w-44">
								<SelectValue placeholder="User type" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="both">All Users</SelectItem>
								<SelectItem value="internal">Internal</SelectItem>
								<SelectItem value="external">External</SelectItem>
							</SelectContent>
						</Select>
					)}
				</div>
				{headerActions}
			</div>

			{users.length === 0 ? (
				<div className="rounded-md border p-8 text-center text-muted-foreground">
					{search
						? emptyState.noResultsMessage(search)
						: emptyState.emptyMessage}
				</div>
			) : (
				<Table>
					<TableHeader>
						<TableRow>
							{selection && <TableHead className="w-12" />}
							{columns.map((column) => (
								<TableHead className={column.className} key={column.id}>
									{getColumnLabel(column)}
								</TableHead>
							))}
							{renderActions && <TableHead className="w-24">Actions</TableHead>}
						</TableRow>
					</TableHeader>
					<TableBody>
						{users.map((user) => (
							<UsersTableRow
								columns={columns}
								key={user.id}
								onRowClick={onRowClick}
								renderActions={renderActions}
								rowClickProps={rowClickProps}
								selection={selection}
								user={user}
							/>
						))}
					</TableBody>
				</Table>
			)}

			<PaginationControls
				onPageChange={onPageChange}
				page={page}
				totalPages={totalPages}
			/>
		</div>
	);
}
