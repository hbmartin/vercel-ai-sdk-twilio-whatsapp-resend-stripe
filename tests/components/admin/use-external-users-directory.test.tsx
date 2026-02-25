import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	getFilterListOptions,
	listExternalUsers,
} from "@/app/admin/actions/invites/invites-actions";
import { useExternalUsersDirectory } from "@/components/admin/invites/use-external-users-directory";
import type { ExternalUserAuthorityUser } from "@/modules/external-users";

vi.mock("@/app/admin/actions/invites/invites-actions", () => ({
	listInvites: vi.fn(),
	createInvite: vi.fn(),
	revokeInvite: vi.fn(),
	copyInviteLink: vi.fn(),
	listExternalUsers: vi.fn(),
	getFilterListOptions: vi.fn(),
}));

const mockedListExternalUsers = vi.mocked(listExternalUsers);
const mockedGetFilterListOptions = vi.mocked(getFilterListOptions);

function createDeferredPromise<T>() {
	let resolvePromise!: (value: T) => void;
	const promise = new Promise<T>((resolve) => {
		resolvePromise = resolve;
	});

	return {
		promise,
		resolve: resolvePromise,
	};
}

function createExternalUser(
	overrides: Partial<ExternalUserAuthorityUser> = {},
): ExternalUserAuthorityUser {
	return {
		name: "User",
		email: "user@example.com",
		phone: "+15555550101",
		externalSource: "attio",
		externalRef: "attio-1",
		...overrides,
	};
}

function Harness() {
	const result = useExternalUsersDirectory({ cacheScope: "test" });

	return (
		<div>
			<span data-testid="count">{result.externalUsers.length}</span>
			<span data-testid="pagination-status">
				{result.externalUsersPaginationState.status}
			</span>
			<span data-testid="has-more">
				{result.externalUsersPaginationState.status === "idle-has-more"
					? "yes"
					: "no"}
			</span>
			<span data-testid="error">
				{result.externalUsersPaginationState.status === "error"
					? result.externalUsersPaginationState.message
					: ""}
			</span>
			<button onClick={result.loadMoreExternalUsers} type="button">
				Load More
			</button>
			<button onClick={result.retryExternalUsers} type="button">
				Retry
			</button>
			<ul>
				{result.externalUsers.map((u) => (
					<li key={u.externalRef}>{u.email}</li>
				))}
			</ul>
		</div>
	);
}

describe("useExternalUsersDirectory", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockedGetFilterListOptions.mockResolvedValue({
			success: true,
			filterListOptions: undefined,
		});
	});

	it("reports loading paginationState while request is in flight", async () => {
		let resolveList!: (
			value: Awaited<ReturnType<typeof listExternalUsers>>,
		) => void;
		mockedListExternalUsers.mockReturnValueOnce(
			new Promise((resolve) => {
				resolveList = resolve;
			}),
		);

		render(<Harness />);

		await waitFor(() => {
			expect(screen.getByTestId("pagination-status").textContent).toBe(
				"loading",
			);
		});

		await act(async () => {
			resolveList({
				success: true,
				users: [createExternalUser()],
				hasMore: false,
				nextOffset: 1,
				total: 1,
				invitedExternalRefs: [],
				isExternalAuthorityConfigured: true,
			});
		});

		await waitFor(() => {
			expect(screen.getByTestId("pagination-status").textContent).not.toBe(
				"loading",
			);
		});
	});

	it("reports loading paginationState before filter-list options resolve", async () => {
		const pendingFilterListOptions =
			createDeferredPromise<Awaited<ReturnType<typeof getFilterListOptions>>>();
		mockedGetFilterListOptions.mockReturnValueOnce(
			pendingFilterListOptions.promise,
		);
		mockedListExternalUsers.mockResolvedValueOnce({
			success: true,
			users: [],
			hasMore: false,
			nextOffset: 0,
			total: 0,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: true,
		});

		render(<Harness />);

		expect(screen.getByTestId("pagination-status").textContent).toBe("loading");
		expect(mockedListExternalUsers).not.toHaveBeenCalled();

		await act(async () => {
			pendingFilterListOptions.resolve({
				success: true,
				filterListOptions: undefined,
			});
		});

		await waitFor(() => {
			expect(mockedListExternalUsers).toHaveBeenCalledTimes(1);
		});
	});

	it("reports idle-complete paginationState when no more pages", async () => {
		mockedListExternalUsers.mockResolvedValueOnce({
			success: true,
			users: [createExternalUser()],
			hasMore: false,
			nextOffset: 1,
			total: 1,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: true,
		});

		render(<Harness />);

		await waitFor(() => {
			expect(screen.getByTestId("pagination-status").textContent).toBe(
				"idle-complete",
			);
			expect(screen.getByTestId("count").textContent).toBe("1");
		});
	});

	it("reports idle-has-more paginationState when more pages exist", async () => {
		const users = Array.from({ length: 25 }, (_, i) =>
			createExternalUser({
				email: `user${i}@example.com`,
				externalRef: `attio-${i}`,
			}),
		);

		mockedListExternalUsers.mockResolvedValueOnce({
			success: true,
			users,
			hasMore: true,
			nextOffset: 25,
			total: 100,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: true,
		});

		render(<Harness />);

		await waitFor(() => {
			expect(screen.getByTestId("pagination-status").textContent).toBe(
				"idle-has-more",
			);
		});
	});

	it("reports error paginationState on failure", async () => {
		mockedListExternalUsers.mockResolvedValueOnce({
			success: false,
			error: "Something broke",
		});

		render(<Harness />);

		await waitFor(() => {
			expect(screen.getByTestId("pagination-status").textContent).toBe("error");
			expect(screen.getByTestId("error").textContent).toBe("Something broke");
		});
	});

	it("does not refetch in a loop when hasMore is true", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		try {
			const users = Array.from({ length: 25 }, (_, i) =>
				createExternalUser({
					email: `user${i}@example.com`,
					externalRef: `attio-${i}`,
				}),
			);

			mockedListExternalUsers.mockResolvedValue({
				success: true,
				users,
				hasMore: true,
				nextOffset: 25,
				total: 100,
				invitedExternalRefs: [],
				isExternalAuthorityConfigured: true,
			});

			render(<Harness />);

			await waitFor(() => {
				expect(screen.getByTestId("count").textContent).toBe("25");
				expect(screen.getByTestId("has-more").textContent).toBe("yes");
			});

			// Advance timers deterministically to ensure no additional fetches are triggered
			vi.advanceTimersByTime(50);
			await vi.runOnlyPendingTimersAsync();

			expect(mockedListExternalUsers).toHaveBeenCalledTimes(1);
		} finally {
			vi.useRealTimers();
		}
	});

	it("preserves existing users when a load-more request fails", async () => {
		const firstPageUsers = Array.from({ length: 25 }, (_, i) =>
			createExternalUser({
				email: `user${i}@example.com`,
				externalRef: `attio-${i}`,
			}),
		);

		mockedListExternalUsers
			.mockResolvedValueOnce({
				success: true,
				users: firstPageUsers,
				hasMore: true,
				nextOffset: 25,
				total: 50,
				invitedExternalRefs: [],
				isExternalAuthorityConfigured: true,
			})
			.mockResolvedValueOnce({
				success: false,
				error: "Temporary failure",
			});

		render(<Harness />);

		await waitFor(() => {
			expect(screen.getByTestId("count").textContent).toBe("25");
		});

		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Load More" }));
		});

		await waitFor(() => {
			expect(screen.getByTestId("error").textContent).toBe("Temporary failure");
		});

		expect(screen.getByTestId("count").textContent).toBe("25");
		expect(screen.getByText("user0@example.com")).toBeTruthy();
	});

	it("preserves existing users when a load-more request throws", async () => {
		const firstPageUsers = [
			createExternalUser({
				email: "alice@example.com",
				externalRef: "attio-alice",
			}),
		];

		mockedListExternalUsers
			.mockResolvedValueOnce({
				success: true,
				users: firstPageUsers,
				hasMore: true,
				nextOffset: 1,
				total: 10,
				invitedExternalRefs: [],
				isExternalAuthorityConfigured: true,
			})
			.mockRejectedValueOnce(new Error("Network error"));

		render(<Harness />);

		await waitFor(() => {
			expect(screen.getByTestId("count").textContent).toBe("1");
		});

		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Load More" }));
		});

		await waitFor(() => {
			expect(screen.getByTestId("error").textContent).toBeTruthy();
		});

		expect(screen.getByTestId("count").textContent).toBe("1");
		expect(screen.getByText("alice@example.com")).toBeTruthy();
	});

	it("uses nextOffset cursor for append requests", async () => {
		mockedListExternalUsers
			.mockResolvedValueOnce({
				success: true,
				users: [
					createExternalUser({
						email: "first@example.com",
						externalRef: "attio-first",
					}),
				],
				hasMore: true,
				nextOffset: 25,
				total: 100,
				invitedExternalRefs: [],
				isExternalAuthorityConfigured: true,
			})
			.mockResolvedValueOnce({
				success: true,
				users: [],
				hasMore: false,
				nextOffset: 25,
				total: 100,
				invitedExternalRefs: [],
				isExternalAuthorityConfigured: true,
			});

		render(<Harness />);

		await waitFor(() => {
			expect(screen.getByTestId("count").textContent).toBe("1");
		});

		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Load More" }));
		});

		await waitFor(() => {
			expect(mockedListExternalUsers).toHaveBeenCalledTimes(2);
		});

		expect(mockedListExternalUsers).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				offset: 25,
			}),
		);
	});

	it("stops pagination when append response does not advance nextOffset", async () => {
		mockedListExternalUsers
			.mockResolvedValueOnce({
				success: true,
				users: [
					createExternalUser({
						email: "first@example.com",
						externalRef: "attio-first",
					}),
				],
				hasMore: true,
				nextOffset: 1,
				total: 100,
				invitedExternalRefs: [],
				isExternalAuthorityConfigured: true,
			})
			.mockResolvedValueOnce({
				success: true,
				users: [],
				hasMore: true,
				nextOffset: 1,
				total: 100,
				invitedExternalRefs: [],
				isExternalAuthorityConfigured: true,
			});

		render(<Harness />);

		await waitFor(() => {
			expect(screen.getByTestId("pagination-status").textContent).toBe(
				"idle-has-more",
			);
		});

		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Load More" }));
		});

		await waitFor(() => {
			expect(screen.getByTestId("pagination-status").textContent).toBe(
				"idle-complete",
			);
		});

		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Load More" }));
		});

		expect(mockedListExternalUsers).toHaveBeenCalledTimes(2);
	});

	it("clears users when a reset request fails", async () => {
		mockedListExternalUsers.mockResolvedValueOnce({
			success: true,
			users: [
				createExternalUser({
					email: "alice@example.com",
					externalRef: "attio-alice",
				}),
			],
			hasMore: false,
			nextOffset: 1,
			total: 1,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: true,
		});

		render(<Harness />);

		await waitFor(() => {
			expect(screen.getByTestId("count").textContent).toBe("1");
		});

		mockedListExternalUsers.mockResolvedValueOnce({
			success: false,
			error: "Authority unavailable",
		});

		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		});

		await waitFor(() => {
			expect(screen.getByTestId("error").textContent).toBe(
				"Authority unavailable",
			);
		});

		expect(screen.getByTestId("count").textContent).toBe("0");
	});
});
