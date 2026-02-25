import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExternalUsersSection } from "@/components/admin/invites/external-users-section";

let intersectionObserverCallback: IntersectionObserverCallback | undefined;

class IntersectionObserverMock {
	constructor(callback: IntersectionObserverCallback) {
		intersectionObserverCallback = callback;
	}

	observe() {}
	unobserve() {}
	disconnect() {}
}

function emitSentinelIntersection(isIntersecting: boolean) {
	intersectionObserverCallback?.(
		[
			{
				isIntersecting,
			} as IntersectionObserverEntry,
		],
		{} as IntersectionObserver,
	);
}

describe("ExternalUsersSection", () => {
	beforeEach(() => {
		intersectionObserverCallback = undefined;
		vi.stubGlobal("IntersectionObserver", IntersectionObserverMock);
		if (!("hasPointerCapture" in HTMLElement.prototype)) {
			Object.defineProperty(HTMLElement.prototype, "hasPointerCapture", {
				configurable: true,
				value: () => false,
			});
		}
		if (!("setPointerCapture" in HTMLElement.prototype)) {
			Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
				configurable: true,
				value: () => undefined,
			});
		}
		if (!("releasePointerCapture" in HTMLElement.prototype)) {
			Object.defineProperty(HTMLElement.prototype, "releasePointerCapture", {
				configurable: true,
				value: () => undefined,
			});
		}
	});

	it("calls onLoadMore when sentinel intersects and hasMore is true", async () => {
		const onLoadMore = vi.fn();

		render(
			<ExternalUsersSection
				canWriteInvites={true}
				creatingExternalUserIds={new Set()}
				expandedExternalUserId={undefined}
				externalStatusFilter={undefined}
				externalUserDetail={{}}
				externalUserSearch=""
				externalUsers={[
					{
						name: "Alice Smith",
						email: "alice@example.com",
						phone: "+15555550101",
						externalSource: "attio",
						externalRef: "attio-1",
					},
				]}
				filterListOptions={undefined}
				formatPhone={(phone) => phone}
				invitedExternalUserIds={new Set()}
				onCreateInviteForExternalUser={() => undefined}
				onExternalStatusFilterChange={() => undefined}
				onExternalUserSearchChange={() => undefined}
				onHoverExternalUser={() => undefined}
				onLoadMore={onLoadMore}
				onRetry={() => undefined}
				onSimulateOnboarding={() => undefined}
				onToggleExternalUser={() => undefined}
				paginationState={{ status: "idle-has-more" }}
			/>,
		);

		emitSentinelIntersection(true);

		await waitFor(() => {
			expect(onLoadMore).toHaveBeenCalledTimes(1);
		});
	});

	it("does not call onLoadMore when hasMore is false", async () => {
		const onLoadMore = vi.fn();

		render(
			<ExternalUsersSection
				canWriteInvites={true}
				creatingExternalUserIds={new Set()}
				expandedExternalUserId={undefined}
				externalStatusFilter={undefined}
				externalUserDetail={{}}
				externalUserSearch=""
				externalUsers={[]}
				filterListOptions={undefined}
				formatPhone={(phone) => phone}
				invitedExternalUserIds={new Set()}
				onCreateInviteForExternalUser={() => undefined}
				onExternalStatusFilterChange={() => undefined}
				onExternalUserSearchChange={() => undefined}
				onHoverExternalUser={() => undefined}
				onLoadMore={onLoadMore}
				onRetry={() => undefined}
				onSimulateOnboarding={() => undefined}
				onToggleExternalUser={() => undefined}
				paginationState={{ status: "idle-complete" }}
			/>,
		);

		emitSentinelIntersection(true);

		await waitFor(() => {
			expect(onLoadMore).not.toHaveBeenCalled();
		});
	});

	it("renders only external status options without an all-statuses select item", async () => {
		render(
			<ExternalUsersSection
				canWriteInvites={true}
				creatingExternalUserIds={new Set()}
				expandedExternalUserId={undefined}
				externalStatusFilter={undefined}
				externalUserDetail={{}}
				externalUserSearch=""
				externalUsers={[]}
				filterListOptions={{
					attributeId: "attr-id",
					attributeSlug: "status",
					statuses: [
						{ id: "status-active", title: "Active" },
						{ id: "status-inactive", title: "Inactive" },
					],
				}}
				formatPhone={(phone) => phone}
				invitedExternalUserIds={new Set()}
				onCreateInviteForExternalUser={() => undefined}
				onExternalStatusFilterChange={() => undefined}
				onExternalUserSearchChange={() => undefined}
				onHoverExternalUser={() => undefined}
				onLoadMore={() => undefined}
				onRetry={() => undefined}
				onSimulateOnboarding={() => undefined}
				onToggleExternalUser={() => undefined}
				paginationState={{ status: "idle-complete" }}
			/>,
		);

		fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });

		expect(await screen.findByRole("option", { name: "Active" })).toBeTruthy();
		expect(
			await screen.findByRole("option", { name: "Inactive" }),
		).toBeTruthy();
		expect(screen.queryByRole("option", { name: "All Statuses" })).toBeNull();
	});

	it("calls onExternalStatusFilterChange with selected status id", async () => {
		const onExternalStatusFilterChange = vi.fn();

		render(
			<ExternalUsersSection
				canWriteInvites={true}
				creatingExternalUserIds={new Set()}
				expandedExternalUserId={undefined}
				externalStatusFilter={undefined}
				externalUserDetail={{}}
				externalUserSearch=""
				externalUsers={[]}
				filterListOptions={{
					attributeId: "attr-id",
					attributeSlug: "status",
					statuses: [{ id: "status-active", title: "Active" }],
				}}
				formatPhone={(phone) => phone}
				invitedExternalUserIds={new Set()}
				onCreateInviteForExternalUser={() => undefined}
				onExternalStatusFilterChange={onExternalStatusFilterChange}
				onExternalUserSearchChange={() => undefined}
				onHoverExternalUser={() => undefined}
				onLoadMore={() => undefined}
				onRetry={() => undefined}
				onSimulateOnboarding={() => undefined}
				onToggleExternalUser={() => undefined}
				paginationState={{ status: "idle-complete" }}
			/>,
		);

		fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
		fireEvent.click(await screen.findByRole("option", { name: "Active" }));

		expect(onExternalStatusFilterChange).toHaveBeenCalledWith("status-active");
	});

	it("shows invited message instead of send invite button", async () => {
		render(
			<ExternalUsersSection
				canWriteInvites={true}
				creatingExternalUserIds={new Set()}
				expandedExternalUserId={undefined}
				externalStatusFilter={undefined}
				externalUserDetail={{}}
				externalUserSearch=""
				externalUsers={[
					{
						name: "Alice Smith",
						email: "alice@example.com",
						phone: "+15555550101",
						externalSource: "attio",
						externalRef: "attio-1",
					},
				]}
				filterListOptions={undefined}
				formatPhone={(phone) => phone}
				invitedExternalUserIds={new Set(["attio::attio-1"])}
				onCreateInviteForExternalUser={() => undefined}
				onExternalStatusFilterChange={() => undefined}
				onExternalUserSearchChange={() => undefined}
				onHoverExternalUser={() => undefined}
				onLoadMore={() => undefined}
				onRetry={() => undefined}
				onSimulateOnboarding={() => undefined}
				onToggleExternalUser={() => undefined}
				paginationState={{ status: "idle-complete" }}
			/>,
		);

		expect(screen.getByText("Invited!")).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Send Invite" })).toBeNull();
	});

	it("does not mark user as invited when only another source shares the same externalRef", () => {
		render(
			<ExternalUsersSection
				canWriteInvites={true}
				creatingExternalUserIds={new Set()}
				expandedExternalUserId={undefined}
				externalStatusFilter={undefined}
				externalUserDetail={{}}
				externalUserSearch=""
				externalUsers={[
					{
						name: "Alice Smith",
						email: "alice@example.com",
						phone: "+15555550101",
						externalSource: "attio",
						externalRef: "shared-ref",
					},
				]}
				filterListOptions={undefined}
				formatPhone={(phone) => phone}
				invitedExternalUserIds={new Set(["salesforce::shared-ref"])}
				onCreateInviteForExternalUser={() => undefined}
				onExternalStatusFilterChange={() => undefined}
				onExternalUserSearchChange={() => undefined}
				onHoverExternalUser={() => undefined}
				onLoadMore={() => undefined}
				onRetry={() => undefined}
				onSimulateOnboarding={() => undefined}
				onToggleExternalUser={() => undefined}
				paginationState={{ status: "idle-complete" }}
			/>,
		);

		expect(screen.queryByText("Invited!")).toBeNull();
		expect(screen.getByRole("button", { name: "Send Invite" })).toBeTruthy();
	});
});
