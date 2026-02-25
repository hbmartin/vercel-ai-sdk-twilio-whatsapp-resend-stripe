import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	createInvite,
	getExternalUserDetail,
	getFilterListOptions,
	getInviteDetail,
	listExternalUsers,
	listInvites,
} from "@/app/admin/actions/invites/invites-actions";
import { InvitesPage } from "@/components/admin/invites/invites-page";
import { toast } from "@/components/toast";

vi.mock("@/app/admin/actions/invites/invites-actions", () => ({
	listInvites: vi.fn(),
	createInvite: vi.fn(),
	revokeInvite: vi.fn(),
	copyInviteLink: vi.fn(),
	getInviteDetail: vi.fn(),
	getExternalUserDetail: vi.fn(),
	listExternalUsers: vi.fn(),
	getFilterListOptions: vi.fn(),
}));

vi.mock("@/components/toast", () => ({
	toast: vi.fn(),
}));

vi.mock("@/components/admin/admin-context", () => ({
	useAdminContext: () => ({
		canWriteInvites: true,
		userEmail: "admin@example.com",
	}),
}));

const mockedListInvites = vi.mocked(listInvites);
const mockedCreateInvite = vi.mocked(createInvite);
const mockedGetInviteDetail = vi.mocked(getInviteDetail);
const mockedGetExternalUserDetail = vi.mocked(getExternalUserDetail);
const mockedListExternalUsers = vi.mocked(listExternalUsers);
const mockedGetFilterListOptions = vi.mocked(getFilterListOptions);
const mockedToast = vi.mocked(toast);

function createDeferredPromise<T>() {
	let resolve: (value: T) => void = () => undefined;
	let reject: (error?: unknown) => void = () => undefined;
	const promise = new Promise<T>((resolvePromise, rejectPromise) => {
		resolve = resolvePromise;
		reject = rejectPromise;
	});
	return { promise, resolve, reject };
}

function createInviteRow(overrides: Record<string, unknown> = {}) {
	return {
		id: "invite-1",
		email: "invitee@example.com",
		name: "Invitee",
		phone: "+15555550101",
		status: "pre_payment",
		stripeCustomerId: null,
		stripeCheckoutSessionId: null,
		trialDaysOverride: null,
		expiresAt: new Date("2026-01-01T00:00:00.000Z"),
		completedAt: null,
		revokedAt: null,
		createdAt: new Date("2025-01-01T00:00:00.000Z"),
		createdBy: "admin-1",
		...overrides,
	};
}

describe("InvitesPage", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockedListInvites.mockResolvedValue({
			success: true,
			invites: [],
			total: 0,
		});
		mockedCreateInvite.mockResolvedValue({
			success: true,
			invite: {
				...createInviteRow(),
				token: "token-1",
			},
		});
		mockedGetFilterListOptions.mockResolvedValue({
			success: true,
			filterListOptions: undefined,
		});
		mockedGetInviteDetail.mockResolvedValue({
			success: true,
			enrichedFields: null,
		});
		mockedGetExternalUserDetail.mockResolvedValue({
			success: true,
			enrichedFields: null,
		});
	});

	it("renders manual create button when external authority is not configured", async () => {
		mockedListExternalUsers.mockResolvedValue({
			success: true,
			users: [],
			hasMore: false,
			nextOffset: 0,
			total: 0,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: false,
		});

		render(<InvitesPage />);

		await waitFor(() => {
			expect(mockedListExternalUsers).toHaveBeenCalled();
		});

		expect(
			await screen.findByRole("button", {
				name: "Create Invite",
			}),
		).toBeTruthy();
		expect(
			screen.queryByPlaceholderText("Search by name, email, or phone..."),
		).toBeNull();
	});

	it("renders external users table and hides manual create button when configured", async () => {
		mockedListExternalUsers.mockResolvedValue({
			success: true,
			users: [
				{
					name: "Alice Smith",
					email: "alice@example.com",
					phone: "+15555550101",
					externalSource: "attio",
					externalRef: "attio-1",
				},
			],
			hasMore: false,
			nextOffset: 0,
			total: 1,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: true,
		});

		render(<InvitesPage />);

		expect(await screen.findByText("alice@example.com")).toBeTruthy();
		expect(
			screen.getByPlaceholderText("Search by name, email, or phone..."),
		).toBeTruthy();
		expect(screen.getAllByRole("button", { name: "Send Invite" })).toHaveLength(
			1,
		);
	});

	it("expands external user rows and shows dynamic enriched fields", async () => {
		mockedListExternalUsers.mockResolvedValue({
			success: true,
			users: [
				{
					name: "Alice Smith",
					email: "alice@example.com",
					phone: "+15555550101",
					externalSource: "attio",
					externalRef: "attio-1",
				},
			],
			hasMore: false,
			nextOffset: 0,
			total: 1,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: true,
		});
		mockedGetExternalUserDetail.mockResolvedValue({
			success: true,
			enrichedFields: {
				"Current Focus": "Operator angel investing",
				"City Preference": "Austin and SF",
			},
		});

		render(<InvitesPage />);

		const emailCell = await screen.findByText("alice@example.com");
		fireEvent.click(emailCell);

		await waitFor(() => {
			expect(mockedGetExternalUserDetail).toHaveBeenCalledWith({
				externalRef: "attio-1",
			});
		});
		expect(await screen.findByText("Current Focus:")).toBeTruthy();
		expect(screen.getByText("Operator angel investing")).toBeTruthy();
		expect(screen.getByText("City Preference:")).toBeTruthy();
		expect(screen.getByText("Austin and SF")).toBeTruthy();
	});

	it("clears phone error when phone becomes valid but external identity is invalid", async () => {
		mockedListExternalUsers.mockResolvedValue({
			success: true,
			users: [],
			hasMore: false,
			nextOffset: 0,
			total: 0,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: false,
		});

		render(<InvitesPage />);

		const createInviteButton = await screen.findByRole("button", {
			name: "Create Invite",
		});
		fireEvent.click(createInviteButton);

		fireEvent.change(screen.getByLabelText("Email *"), {
			target: { value: "new-user@example.com" },
		});
		fireEvent.change(screen.getByLabelText("Name *"), {
			target: { value: "New User" },
		});
		fireEvent.change(screen.getByLabelText("External Source *"), {
			target: { value: "attio" },
		});
		fireEvent.change(screen.getByLabelText("External Ref *"), {
			target: { value: "attio-1" },
		});
		fireEvent.change(screen.getByLabelText("Phone *"), {
			target: { value: "123" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create" }));

		expect(
			await screen.findByText(
				"Please enter a valid phone number in E.164 format (e.g. +1234567890)",
			),
		).toBeTruthy();

		fireEvent.change(screen.getByLabelText("Phone *"), {
			target: { value: "+15555550101" },
		});
		fireEvent.change(screen.getByLabelText("External Ref *"), {
			target: { value: "" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create" }));

		await waitFor(() => {
			expect(
				screen.queryByText(
					"Please enter a valid phone number in E.164 format (e.g. +1234567890)",
				),
			).toBeNull();
		});
		expect(
			screen.getByText("Please enter a valid external reference"),
		).toBeTruthy();
		expect(mockedCreateInvite).not.toHaveBeenCalled();
	});

	it("resets manual create invite external fields and phone error after cancel", async () => {
		mockedListExternalUsers.mockResolvedValue({
			success: true,
			users: [],
			hasMore: false,
			nextOffset: 0,
			total: 0,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: false,
		});

		render(<InvitesPage />);

		fireEvent.click(
			await screen.findByRole("button", {
				name: "Create Invite",
			}),
		);
		fireEvent.change(screen.getByLabelText("Email *"), {
			target: { value: "new-user@example.com" },
		});
		fireEvent.change(screen.getByLabelText("Name *"), {
			target: { value: "New User" },
		});
		fireEvent.change(screen.getByLabelText("External Source *"), {
			target: { value: "attio" },
		});
		fireEvent.change(screen.getByLabelText("External Ref *"), {
			target: { value: "attio-1" },
		});
		fireEvent.change(screen.getByLabelText("Phone *"), {
			target: { value: "123" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create" }));

		expect(
			await screen.findByText(
				"Please enter a valid phone number in E.164 format (e.g. +1234567890)",
			),
		).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		fireEvent.click(screen.getByRole("button", { name: "Create Invite" }));

		expect(
			(screen.getByLabelText("External Source *") as HTMLInputElement).value,
		).toBe("");
		expect(
			(screen.getByLabelText("External Ref *") as HTMLInputElement).value,
		).toBe("");
		expect(
			screen.queryByText(
				"Please enter a valid phone number in E.164 format (e.g. +1234567890)",
			),
		).toBeNull();
	});

	it("optimistically shows skeleton table while loading then shows create button when not configured", async () => {
		const pendingRequest =
			createDeferredPromise<Awaited<ReturnType<typeof listExternalUsers>>>();
		mockedListExternalUsers.mockReturnValueOnce(pendingRequest.promise);

		render(<InvitesPage />);

		expect(
			screen.getByPlaceholderText("Search by name, email, or phone..."),
		).toBeTruthy();
		const skeletonCells = document.querySelectorAll(".animate-pulse");
		expect(skeletonCells.length).toBeGreaterThan(0);
		expect(screen.queryByRole("button", { name: "Create Invite" })).toBeNull();

		pendingRequest.resolve({
			success: true,
			users: [],
			hasMore: false,
			nextOffset: 0,
			total: 0,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: false,
		});

		expect(
			await screen.findByRole("button", { name: "Create Invite" }),
		).toBeTruthy();
		expect(
			screen.queryByPlaceholderText("Search by name, email, or phone..."),
		).toBeNull();
	});

	it("waits for filter-list options to resolve before first external users fetch", async () => {
		const pendingFilterListOptions =
			createDeferredPromise<Awaited<ReturnType<typeof getFilterListOptions>>>();

		mockedGetFilterListOptions.mockReturnValueOnce(
			pendingFilterListOptions.promise,
		);
		mockedListExternalUsers.mockResolvedValue({
			success: true,
			users: [],
			hasMore: false,
			nextOffset: 0,
			total: 0,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: true,
		});

		render(<InvitesPage />);

		expect(mockedListExternalUsers).not.toHaveBeenCalled();
		const skeletonCells = document.querySelectorAll(".animate-pulse");
		expect(skeletonCells.length).toBeGreaterThan(0);
		expect(screen.queryByText("No external users found")).toBeNull();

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

	it("does not trigger external user fetch after unmount when filter-list request resolves late", async () => {
		const pendingFilterListOptions =
			createDeferredPromise<Awaited<ReturnType<typeof getFilterListOptions>>>();

		mockedGetFilterListOptions.mockReturnValueOnce(
			pendingFilterListOptions.promise,
		);
		mockedListExternalUsers.mockResolvedValue({
			success: true,
			users: [],
			hasMore: false,
			nextOffset: 0,
			total: 0,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: true,
		});

		const { unmount } = render(<InvitesPage />);
		unmount();

		await act(async () => {
			pendingFilterListOptions.resolve({
				success: true,
				filterListOptions: undefined,
			});
		});

		expect(mockedListExternalUsers).not.toHaveBeenCalled();
	});

	it("shows skeleton rows while external users are pending", async () => {
		const pendingSearchRequest =
			createDeferredPromise<Awaited<ReturnType<typeof listExternalUsers>>>();
		mockedListExternalUsers
			.mockResolvedValueOnce({
				success: true,
				users: [],
				hasMore: false,
				nextOffset: 0,
				total: 0,
				invitedExternalRefs: [],
				isExternalAuthorityConfigured: true,
			})
			.mockReturnValueOnce(pendingSearchRequest.promise);

		render(<InvitesPage />);

		await waitFor(() => {
			expect(mockedListExternalUsers).toHaveBeenCalledTimes(1);
		});

		vi.useFakeTimers();
		try {
			await act(async () => {
				fireEvent.change(
					screen.getByPlaceholderText("Search by name, email, or phone..."),
					{ target: { value: "alice" } },
				);
				await vi.advanceTimersByTimeAsync(300);
			});

			expect(mockedListExternalUsers).toHaveBeenCalledTimes(2);
			const skeletonCells = document.querySelectorAll(".animate-pulse");
			expect(skeletonCells.length).toBeGreaterThan(0);
			expect(screen.queryByText("No external users found")).toBeNull();
		} finally {
			vi.useRealTimers();
		}

		await act(async () => {
			pendingSearchRequest.resolve({
				success: true,
				users: [],
				hasMore: false,
				nextOffset: 0,
				total: 0,
				invitedExternalRefs: [],
				isExternalAuthorityConfigured: true,
			});
		});

		await waitFor(() => {
			const remainingSkeletons = document.querySelectorAll(
				"tbody .animate-pulse",
			);
			expect(remainingSkeletons.length).toBe(0);
		});
	});

	it("ignores stale external user responses when a newer search resolves first", async () => {
		const firstSearchRequest =
			createDeferredPromise<Awaited<ReturnType<typeof listExternalUsers>>>();
		const secondSearchRequest =
			createDeferredPromise<Awaited<ReturnType<typeof listExternalUsers>>>();

		mockedListExternalUsers
			.mockResolvedValueOnce({
				success: true,
				users: [],
				hasMore: false,
				nextOffset: 0,
				total: 0,
				invitedExternalRefs: [],
				isExternalAuthorityConfigured: true,
			})
			.mockReturnValueOnce(firstSearchRequest.promise)
			.mockReturnValueOnce(secondSearchRequest.promise);

		render(<InvitesPage />);

		await waitFor(() => {
			expect(mockedListExternalUsers).toHaveBeenCalledTimes(1);
		});

		const searchInput = screen.getByPlaceholderText(
			"Search by name, email, or phone...",
		);

		fireEvent.change(searchInput, { target: { value: "alice" } });
		await waitFor(
			() => {
				expect(mockedListExternalUsers).toHaveBeenCalledTimes(2);
			},
			{ timeout: 2000 },
		);

		fireEvent.change(searchInput, { target: { value: "bob" } });
		await waitFor(
			() => {
				expect(mockedListExternalUsers).toHaveBeenCalledTimes(3);
			},
			{ timeout: 2000 },
		);

		secondSearchRequest.resolve({
			success: true,
			users: [
				{
					name: "Bob Reader",
					email: "bob@example.com",
					phone: "+15555550202",
					externalSource: "attio",
					externalRef: "attio-bob",
				},
			],
			hasMore: false,
			nextOffset: 0,
			total: 1,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: true,
		});

		expect(await screen.findByText("bob@example.com")).toBeTruthy();

		firstSearchRequest.resolve({
			success: true,
			users: [
				{
					name: "Alice Writer",
					email: "alice@example.com",
					phone: "+15555550303",
					externalSource: "attio",
					externalRef: "attio-alice",
				},
			],
			hasMore: false,
			nextOffset: 0,
			total: 1,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: true,
		});

		await waitFor(() => {
			const staleSkeletons = document.querySelectorAll("tbody .animate-pulse");
			expect(staleSkeletons.length).toBe(0);
		});

		expect(screen.getByText("bob@example.com")).toBeTruthy();
		expect(screen.queryByText("alice@example.com")).toBeNull();
	});

	it("shows invited state for external users with existing externalRef", async () => {
		mockedListExternalUsers.mockResolvedValue({
			success: true,
			users: [
				{
					name: "Alice Smith",
					email: "alice@example.com",
					phone: "+15555550101",
					externalSource: "attio",
					externalRef: "attio-1",
				},
			],
			hasMore: false,
			nextOffset: 0,
			total: 1,
			invitedExternalRefs: ["attio::attio-1"],
			isExternalAuthorityConfigured: true,
		});

		render(<InvitesPage />);

		expect(await screen.findByText("Invited!")).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Send Invite" })).toBeNull();
	});

	it("creates invite from external user row action", async () => {
		mockedListExternalUsers.mockResolvedValue({
			success: true,
			users: [
				{
					name: "Alice Smith",
					email: "alice@example.com",
					phone: "+15555550101",
					externalSource: "attio",
					externalRef: "attio-1",
				},
			],
			hasMore: false,
			nextOffset: 0,
			total: 1,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: true,
		});

		render(<InvitesPage />);

		const sendButton = await screen.findByRole("button", {
			name: "Send Invite",
		});
		fireEvent.click(sendButton);
		expect(
			await screen.findByText(
				"Review the recipient and confirm trial days before sending.",
			),
		).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "Send Invite" }));

		await waitFor(() => {
			expect(mockedCreateInvite).toHaveBeenCalledWith({
				email: "alice@example.com",
				name: "Alice Smith",
				phone: "+15555550101",
				externalRef: "attio-1",
				externalSource: "attio",
				trialDaysOverride: undefined,
			});
		});
		expect(await screen.findByText("Invited!")).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Send Invite" })).toBeNull();
	});

	it("creates invite with trial days override from send invite dialog", async () => {
		mockedListExternalUsers.mockResolvedValue({
			success: true,
			users: [
				{
					name: "Alice Smith",
					email: "alice@example.com",
					phone: "+15555550101",
					externalSource: "attio",
					externalRef: "attio-1",
				},
			],
			hasMore: false,
			nextOffset: 0,
			total: 1,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: true,
		});

		render(<InvitesPage defaultTrialDays={30} />);

		fireEvent.click(
			await screen.findByRole("button", {
				name: "Send Invite",
			}),
		);
		fireEvent.change(screen.getByLabelText("Trial Days"), {
			target: { value: "10" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Send Invite" }));

		await waitFor(() => {
			expect(mockedCreateInvite).toHaveBeenCalledWith({
				email: "alice@example.com",
				name: "Alice Smith",
				phone: "+15555550101",
				externalRef: "attio-1",
				externalSource: "attio",
				trialDaysOverride: 10,
			});
		});
	});

	it("shows toast when invite succeeds but external status sync fails", async () => {
		mockedListExternalUsers.mockResolvedValue({
			success: true,
			users: [
				{
					name: "Alice Smith",
					email: "alice@example.com",
					phone: "+15555550101",
					externalSource: "attio",
					externalRef: "attio-1",
				},
			],
			hasMore: false,
			nextOffset: 0,
			total: 1,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: true,
		});
		mockedCreateInvite.mockResolvedValue({
			success: true,
			invite: {
				...createInviteRow(),
				token: "token-1",
			},
			warning: {
				code: "external_status_update_failed",
				message: "Invite created, but external status sync failed.",
			},
		});

		render(<InvitesPage />);

		const sendButton = await screen.findByRole("button", {
			name: "Send Invite",
		});
		fireEvent.click(sendButton);
		fireEvent.click(screen.getByRole("button", { name: "Send Invite" }));

		await waitFor(() => {
			expect(mockedToast).toHaveBeenCalledWith({
				type: "error",
				description: "Invite created, but external status sync failed.",
			});
		});
	});

	it("formats phone numbers for display in external users and invites tables", async () => {
		mockedListExternalUsers.mockResolvedValue({
			success: true,
			users: [
				{
					name: "Alice Smith",
					email: "alice@example.com",
					phone: "+15555550101",
					externalSource: "attio",
					externalRef: "attio-1",
				},
			],
			hasMore: false,
			nextOffset: 0,
			total: 1,
			invitedExternalRefs: [],
			isExternalAuthorityConfigured: true,
		});
		mockedListInvites.mockResolvedValue({
			success: true,
			invites: [createInviteRow({ phone: "+15555550101" })],
			total: 1,
		});

		render(<InvitesPage />);

		expect(await screen.findByText("alice@example.com")).toBeTruthy();

		const formattedPhoneCells = screen.getAllByText("+1 555 555 0101");
		expect(formattedPhoneCells).toHaveLength(2);
		expect(screen.queryByText("+15555550101")).toBeNull();
	});

	it("enforces read-only mode when configured external-users fetch fails", async () => {
		mockedListExternalUsers.mockResolvedValue({
			success: false,
			error: "Authority unavailable",
		});

		render(<InvitesPage />);

		expect(await screen.findByText("Authority unavailable")).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Create Invite" })).toBeNull();
	});
});
