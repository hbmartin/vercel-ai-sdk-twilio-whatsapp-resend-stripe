import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { UserForTemplateSend } from "@/app/admin/actions/templates";
import { UserSelectionTable } from "@/components/admin/templates/user-selection-table";
import type {
	E164PhoneNumber,
	NormalizedEmail,
	UserId,
} from "@/modules/kernel/domain";

describe("UserSelectionTable", () => {
	const mockUsers: UserForTemplateSend[] = [
		{
			id: "user-1" as UserId,
			email: "alice@example.com" as NormalizedEmail,
			phone: "+15551234567" as E164PhoneNumber,
		},
		{
			id: "user-2" as UserId,
			email: "bob@example.com" as NormalizedEmail,
			phone: "+15559876543" as E164PhoneNumber,
		},
		{
			id: "user-3" as UserId,
			email: "charlie@example.com" as NormalizedEmail,
			phone: "+15555555555" as E164PhoneNumber,
		},
	];

	it("renders user list", () => {
		const onSelectionChange = vi.fn();
		render(
			<UserSelectionTable
				onSelectionChange={onSelectionChange}
				selectedIds={new Set()}
				users={mockUsers}
			/>,
		);

		expect(screen.getByText("alice@example.com")).toBeTruthy();
		expect(screen.getByText("bob@example.com")).toBeTruthy();
		expect(screen.getByText("charlie@example.com")).toBeTruthy();
	});

	it("shows selection count", () => {
		const onSelectionChange = vi.fn();
		render(
			<UserSelectionTable
				onSelectionChange={onSelectionChange}
				selectedIds={new Set(["user-1", "user-2"])}
				users={mockUsers}
			/>,
		);

		expect(screen.getByText("2 of 3 selected")).toBeTruthy();
	});

	it("filters users by email search", () => {
		const onSelectionChange = vi.fn();
		render(
			<UserSelectionTable
				onSelectionChange={onSelectionChange}
				selectedIds={new Set()}
				users={mockUsers}
			/>,
		);

		const searchInput = screen.getByPlaceholderText(
			"Search by email or phone...",
		);
		fireEvent.change(searchInput, { target: { value: "alice" } });

		expect(screen.getByText("alice@example.com")).toBeTruthy();
		expect(screen.queryByText("bob@example.com")).toBeNull();
	});

	it("filters users by phone search", () => {
		const onSelectionChange = vi.fn();
		render(
			<UserSelectionTable
				onSelectionChange={onSelectionChange}
				selectedIds={new Set()}
				users={mockUsers}
			/>,
		);

		const searchInput = screen.getByPlaceholderText(
			"Search by email or phone...",
		);
		fireEvent.change(searchInput, { target: { value: "9876" } });

		expect(screen.queryByText("alice@example.com")).toBeNull();
		expect(screen.getByText("bob@example.com")).toBeTruthy();
	});

	it("calls onSelectionChange when selecting a user", () => {
		const onSelectionChange = vi.fn();
		render(
			<UserSelectionTable
				onSelectionChange={onSelectionChange}
				selectedIds={new Set()}
				users={mockUsers}
			/>,
		);

		const checkboxes = screen.getAllByRole("checkbox");
		fireEvent.click(checkboxes[1]); // First user checkbox (index 0 is select all)

		expect(onSelectionChange).toHaveBeenCalledWith(new Set(["user-1"]));
	});

	it("calls onSelectionChange when deselecting a user", () => {
		const onSelectionChange = vi.fn();
		render(
			<UserSelectionTable
				onSelectionChange={onSelectionChange}
				selectedIds={new Set(["user-1", "user-2"])}
				users={mockUsers}
			/>,
		);

		const checkboxes = screen.getAllByRole("checkbox");
		fireEvent.click(checkboxes[1]); // First user checkbox

		expect(onSelectionChange).toHaveBeenCalledWith(new Set(["user-2"]));
	});

	it("selects all filtered users when select all is clicked", () => {
		const onSelectionChange = vi.fn();
		render(
			<UserSelectionTable
				onSelectionChange={onSelectionChange}
				selectedIds={new Set()}
				users={mockUsers}
			/>,
		);

		const selectAllCheckbox = screen.getAllByRole("checkbox")[0];
		fireEvent.click(selectAllCheckbox);

		expect(onSelectionChange).toHaveBeenCalledWith(
			new Set(["user-1", "user-2", "user-3"]),
		);
	});

	it("deselects all filtered users when select all is unchecked", () => {
		const onSelectionChange = vi.fn();
		render(
			<UserSelectionTable
				onSelectionChange={onSelectionChange}
				selectedIds={new Set(["user-1", "user-2", "user-3"])}
				users={mockUsers}
			/>,
		);

		const selectAllCheckbox = screen.getAllByRole("checkbox")[0];
		fireEvent.click(selectAllCheckbox);

		expect(onSelectionChange).toHaveBeenCalledWith(new Set());
	});

	it("preserves selections outside filter when select all is clicked", () => {
		const onSelectionChange = vi.fn();
		render(
			<UserSelectionTable
				onSelectionChange={onSelectionChange}
				selectedIds={new Set(["user-3"])}
				users={mockUsers}
			/>,
		);

		const searchInput = screen.getByPlaceholderText(
			"Search by email or phone...",
		);
		fireEvent.change(searchInput, { target: { value: "alice" } });

		const selectAllCheckbox = screen.getAllByRole("checkbox")[0];
		fireEvent.click(selectAllCheckbox);

		expect(onSelectionChange).toHaveBeenCalledWith(
			new Set(["user-1", "user-3"]),
		);
	});

	it("preserves selections outside filter when select all is unchecked", () => {
		const onSelectionChange = vi.fn();
		render(
			<UserSelectionTable
				onSelectionChange={onSelectionChange}
				selectedIds={new Set(["user-1", "user-2", "user-3"])}
				users={mockUsers}
			/>,
		);

		const searchInput = screen.getByPlaceholderText(
			"Search by email or phone...",
		);
		fireEvent.change(searchInput, { target: { value: "alice" } });

		const selectAllCheckbox = screen.getAllByRole("checkbox")[0];
		fireEvent.click(selectAllCheckbox);

		expect(onSelectionChange).toHaveBeenCalledWith(
			new Set(["user-2", "user-3"]),
		);
	});

	it("shows empty state when no users match search", () => {
		const onSelectionChange = vi.fn();
		render(
			<UserSelectionTable
				onSelectionChange={onSelectionChange}
				selectedIds={new Set()}
				users={mockUsers}
			/>,
		);

		const searchInput = screen.getByPlaceholderText(
			"Search by email or phone...",
		);
		fireEvent.change(searchInput, { target: { value: "nonexistent" } });

		expect(screen.getByText("No users match your search")).toBeTruthy();
	});

	it("shows empty state when no users", () => {
		const onSelectionChange = vi.fn();
		render(
			<UserSelectionTable
				onSelectionChange={onSelectionChange}
				selectedIds={new Set()}
				users={[]}
			/>,
		);

		expect(screen.getByText("No users found")).toBeTruthy();
	});

	it("disables checkboxes when disabled prop is true", () => {
		const onSelectionChange = vi.fn();
		render(
			<UserSelectionTable
				disabled={true}
				onSelectionChange={onSelectionChange}
				selectedIds={new Set()}
				users={mockUsers}
			/>,
		);

		const checkboxes = screen.getAllByRole("checkbox");
		for (const checkbox of checkboxes) {
			expect((checkbox as HTMLInputElement).disabled).toBe(true);
		}
	});
});
