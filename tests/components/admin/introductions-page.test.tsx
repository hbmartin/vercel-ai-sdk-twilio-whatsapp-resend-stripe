import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	createDemoIntroductionRequestAction,
	generateIntroDraftAction,
	getIntroductionRequestDetailAction,
	listDemoUsersAction,
	listIntroductionRequestsAction,
	searchInternalCandidatesAction,
	sendIntroductionAction,
} from "@/app/admin/actions/introductions";
import { IntroductionsPage } from "@/components/admin/introductions/introductions-page";

vi.mock("@/app/admin/actions/introductions", () => ({
	listIntroductionRequestsAction: vi.fn(),
	listDemoUsersAction: vi.fn(),
	createDemoIntroductionRequestAction: vi.fn(),
	getIntroductionRequestDetailAction: vi.fn(),
	searchInternalCandidatesAction: vi.fn(),
	generateIntroDraftAction: vi.fn(),
	sendIntroductionAction: vi.fn(),
}));

vi.mock("@/components/toast", () => ({
	toast: vi.fn(),
}));

const mockedListRequests = vi.mocked(listIntroductionRequestsAction);
const mockedListDemoUsers = vi.mocked(listDemoUsersAction);
const mockedCreateDemoRequest = vi.mocked(createDemoIntroductionRequestAction);
const mockedGetDetail = vi.mocked(getIntroductionRequestDetailAction);
const mockedSearchInternal = vi.mocked(searchInternalCandidatesAction);
const mockedGenerateDraft = vi.mocked(generateIntroDraftAction);
const mockedSendIntro = vi.mocked(sendIntroductionAction);

const requestRow = {
	id: "request-1",
	requesterUserId: "requester-1",
	requesterName: "Requester One",
	requestSummary: "Need an intro to climate founders",
	introsMade: 0,
	createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

const requestRowTwo = {
	id: "request-2",
	requesterUserId: "requester-2",
	requesterName: "Requester Two",
	requestSummary: "Looking for biotech operators",
	introsMade: 1,
	createdAt: new Date("2026-01-03T00:00:00.000Z"),
};

const requestRowThree = {
	id: "request-3",
	requesterUserId: "requester-3",
	requesterName: "Requester Three",
	requestSummary: "Need consumer GTM advisors",
	introsMade: 2,
	createdAt: new Date("2026-01-04T00:00:00.000Z"),
};

const requestDetail = {
	requestId: "request-1",
	requester: {
		id: "requester-1",
		name: "Requester One",
		email: "requester@example.com",
		phone: "+13105550001",
		kind: "internal" as const,
		status: "active" as const,
		onboardingProfile: undefined,
		onboardingSummary: "Investor focused on climate tech",
	},
	originalMessages: [{ text: "Need an intro to climate founders" }],
	structuredCriteria: { industryExpertise: ["climate"] },
	notes: null,
	createdAt: new Date("2026-01-01T00:00:00.000Z"),
	introsMade: 0,
	introducedCandidates: [],
	requesterExternalAttributes: undefined,
};

function createDeferred<T>(): {
	promise: Promise<T>;
	resolve: (value: T) => void;
	reject: (reason?: unknown) => void;
} {
	let resolvePromise: (value: T) => void = () => undefined;
	let rejectPromise: (reason?: unknown) => void = () => undefined;
	const promise = new Promise<T>((resolve, reject) => {
		resolvePromise = resolve;
		rejectPromise = reject;
	});
	return {
		promise,
		resolve: resolvePromise,
		reject: rejectPromise,
	};
}

describe("IntroductionsPage", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockedListRequests.mockResolvedValue({
			success: true,
			requests: [requestRow],
		});
		mockedListDemoUsers.mockResolvedValue({
			success: true,
			users: [
				{
					id: "demo-user-1",
					name: "Demo User One",
					email: "demo-user-1@example.com",
				},
			],
		});
		mockedCreateDemoRequest.mockResolvedValue({
			success: true,
			requestId: "demo-request-1",
		});
		mockedGetDetail.mockResolvedValue({
			success: true,
			detail: requestDetail,
		});
		mockedSearchInternal.mockResolvedValue({
			success: true,
			candidates: [
				{
					user: {
						id: "candidate-disabled",
						name: "Already Introduced",
						email: "disabled@example.com",
						phone: "+13105550002",
						kind: "internal",
						status: "active",
						onboardingProfile: undefined,
						onboardingSummary: null,
					},
					introducedAt: new Date("2026-01-02T00:00:00.000Z"),
				},
				{
					user: {
						id: "candidate-available",
						name: "Available Candidate",
						email: "available@example.com",
						phone: "+13105550003",
						kind: "internal",
						status: "active",
						onboardingProfile: undefined,
						onboardingSummary: null,
					},
					introducedAt: null,
				},
			],
		});
		mockedGenerateDraft.mockResolvedValue({
			success: true,
			draft: {
				aiIntro:
					"This is a generated mutual introduction message that is intentionally longer than one hundred characters so the send button can become enabled.",
				requester: requestDetail.requester,
				candidate: {
					id: "candidate-available",
					name: "Available Candidate",
					email: "available@example.com",
					phone: "+13105550003",
					kind: "internal",
					status: "active",
					onboardingProfile: undefined,
					onboardingSummary: null,
				},
				requesterExternalAttributes: undefined,
				candidateExternalAttributes: undefined,
			},
		});
		mockedSendIntro.mockResolvedValue({
			success: true,
			result: {
				outcome: "sent",
				requesterName: "Requester One",
				candidateName: "Available Candidate",
			},
		});
	});

	it("loads open requests by default", async () => {
		render(
			<IntroductionsPage
				canUseDemoMode={true}
				canWriteIntroductions={true}
				initialDemoMode={false}
				initialOpenOnly={true}
				initialRequestId={undefined}
				initialRequests={[requestRow]}
			/>,
		);

		await waitFor(() => {
			expect(mockedListRequests).toHaveBeenCalledWith({
				openOnly: true,
				mode: "live",
			});
		});
	});

	it("disables already-introduced candidates and enforces 100-char send minimum", async () => {
		render(
			<IntroductionsPage
				canUseDemoMode={true}
				canWriteIntroductions={true}
				initialDemoMode={false}
				initialOpenOnly={true}
				initialRequestId={undefined}
				initialRequests={[requestRow]}
			/>,
		);

		fireEvent.click(await screen.findByText("Requester One"));

		expect(await screen.findByText("Already Introduced")).toBeTruthy();
		const introducedOnLabel = `Introduced on ${new Intl.DateTimeFormat(
			"en-US",
			{
				month: "short",
				day: "numeric",
				year: "numeric",
			},
		).format(new Date("2026-01-02T00:00:00.000Z"))}`;
		expect(await screen.findByText(introducedOnLabel)).toBeTruthy();

		fireEvent.click(await screen.findByText("Available Candidate"));
		fireEvent.click(screen.getByRole("button", { name: "Make Introduction" }));

		await waitFor(() => {
			expect(mockedGenerateDraft).toHaveBeenCalled();
		});

		const sendButton = await screen.findByRole("button", {
			name: "Send Introduction",
		});
		expect((sendButton as HTMLButtonElement).disabled).toBe(false);

		fireEvent.change(
			screen.getByPlaceholderText("Write your introduction..."),
			{
				target: { value: "short message" },
			},
		);
		expect(
			screen.getByText(`${"short message".length}/100 minimum characters`),
		).toBeTruthy();
		expect((sendButton as HTMLButtonElement).disabled).toBe(true);
	});

	it("keeps manual intro text when draft generation resolves after typing", async () => {
		const slowDraft =
			createDeferred<Awaited<ReturnType<typeof generateIntroDraftAction>>>();
		mockedGenerateDraft.mockImplementation(() => slowDraft.promise);

		render(
			<IntroductionsPage
				canUseDemoMode={true}
				canWriteIntroductions={true}
				initialDemoMode={false}
				initialOpenOnly={true}
				initialRequestId={undefined}
				initialRequests={[requestRow]}
			/>,
		);

		fireEvent.click(await screen.findByText("Requester One"));
		fireEvent.click(await screen.findByText("Available Candidate"));
		fireEvent.click(screen.getByRole("button", { name: "Make Introduction" }));

		const introInput = await screen.findByPlaceholderText(
			"Write your introduction...",
		);
		const manualIntro =
			"This is a manually typed introduction that should remain in place while the draft request is still pending and later resolves.";
		fireEvent.change(introInput, {
			target: { value: manualIntro },
		});

		const sendButtonWhileLoading = screen.getByRole("button", {
			name: "Send Introduction",
		});
		expect((sendButtonWhileLoading as HTMLButtonElement).disabled).toBe(true);

		slowDraft.resolve({
			success: true,
			draft: {
				aiIntro:
					"This AI draft should not replace manually typed content after the admin has started editing the field.",
				requester: requestDetail.requester,
				candidate: {
					id: "candidate-available",
					name: "Available Candidate",
					email: "available@example.com",
					phone: "+13105550003",
					kind: "internal",
					status: "active",
					onboardingProfile: undefined,
					onboardingSummary: null,
				},
				requesterExternalAttributes: undefined,
				candidateExternalAttributes: undefined,
			},
		});

		await waitFor(() => {
			const currentValue = (
				screen.getByPlaceholderText(
					"Write your introduction...",
				) as HTMLTextAreaElement
			).value;
			expect(currentValue).toBe(manualIntro);
		});

		const sendButtonAfterDraft = screen.getByRole("button", {
			name: "Send Introduction",
		});
		expect((sendButtonAfterDraft as HTMLButtonElement).disabled).toBe(false);
	});

	it("wraps long request content to prevent horizontal overflow in the detail dialog", async () => {
		render(
			<IntroductionsPage
				canUseDemoMode={true}
				canWriteIntroductions={true}
				initialDemoMode={false}
				initialOpenOnly={true}
				initialRequestId={undefined}
				initialRequests={[requestRow]}
			/>,
		);

		fireEvent.click(await screen.findByText("Requester One"));

		const rawMessageHeading = await screen.findByText("Raw Message");
		const rawMessage = rawMessageHeading.parentElement?.querySelector("p.mt-2");
		expect(rawMessage?.className).toContain("break-words");

		const structuredDataHeading = await screen.findByText("Structured Data");
		const structuredData =
			structuredDataHeading.parentElement?.querySelector("pre");
		expect(structuredData?.className).toContain("overflow-x-auto");
		expect(structuredData?.className).toContain("whitespace-pre");
	});

	it("shows a loading row instead of the empty-state message while requests are refreshing", async () => {
		const pendingRequests =
			createDeferred<
				Awaited<ReturnType<typeof listIntroductionRequestsAction>>
			>();
		mockedListRequests.mockImplementation(() => pendingRequests.promise);

		render(
			<IntroductionsPage
				canUseDemoMode={true}
				canWriteIntroductions={true}
				initialDemoMode={false}
				initialOpenOnly={true}
				initialRequestId={undefined}
				initialRequests={[]}
			/>,
		);

		expect(
			await screen.findByText("Loading introduction requests..."),
		).toBeTruthy();
		expect(screen.queryByText("No introduction requests found.")).toBeNull();

		pendingRequests.resolve({
			success: true,
			requests: [requestRow],
		});

		expect(await screen.findByText("Requester One")).toBeTruthy();
	});

	it("shows an explicit error row when loading requests fails with no existing data", async () => {
		mockedListRequests.mockResolvedValueOnce({
			success: false,
			error: "Could not load introduction requests.",
		});

		render(
			<IntroductionsPage
				canUseDemoMode={true}
				canWriteIntroductions={true}
				initialDemoMode={false}
				initialOpenOnly={true}
				initialRequestId={undefined}
				initialRequests={[]}
			/>,
		);

		expect(
			await screen.findByText("Error loading introduction requests."),
		).toBeTruthy();
		expect(screen.queryByText("No introduction requests found.")).toBeNull();
	});

	it("preserves previous rows and shows a refresh error row when a refresh fails", async () => {
		mockedListRequests.mockResolvedValueOnce({
			success: false,
			error: "Refresh failed.",
		});

		render(
			<IntroductionsPage
				canUseDemoMode={true}
				canWriteIntroductions={true}
				initialDemoMode={false}
				initialOpenOnly={true}
				initialRequestId={undefined}
				initialRequests={[requestRow]}
			/>,
		);

		expect(await screen.findByText("Requester One")).toBeTruthy();
		expect(
			await screen.findByText(
				"Error refreshing introduction requests. Showing last known results.",
			),
		).toBeTruthy();
		expect(screen.queryByText("No introduction requests found.")).toBeNull();
	});

	it("keeps the latest request results when refresh responses resolve out of order", async () => {
		const slowerRefresh =
			createDeferred<
				Awaited<ReturnType<typeof listIntroductionRequestsAction>>
			>();
		const fasterRefresh =
			createDeferred<
				Awaited<ReturnType<typeof listIntroductionRequestsAction>>
			>();
		mockedListRequests
			.mockResolvedValueOnce({
				success: true,
				requests: [requestRow],
			})
			.mockImplementationOnce(() => slowerRefresh.promise)
			.mockImplementationOnce(() => fasterRefresh.promise);

		render(
			<IntroductionsPage
				canUseDemoMode={true}
				canWriteIntroductions={true}
				initialDemoMode={false}
				initialOpenOnly={true}
				initialRequestId={undefined}
				initialRequests={[requestRow]}
			/>,
		);

		expect(await screen.findByText("Requester One")).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
		fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

		fasterRefresh.resolve({
			success: true,
			requests: [requestRowTwo],
		});
		expect(await screen.findByText("Requester Two")).toBeTruthy();

		slowerRefresh.resolve({
			success: true,
			requests: [requestRowThree],
		});

		await waitFor(() => {
			expect(screen.queryByText("Requester Three")).toBeNull();
			expect(screen.getByText("Requester Two")).toBeTruthy();
		});
	});

	it("clears stale request rows immediately when switching data source mode", async () => {
		const modeSwitchLoad =
			createDeferred<
				Awaited<ReturnType<typeof listIntroductionRequestsAction>>
			>();
		mockedListRequests
			.mockResolvedValueOnce({
				success: true,
				requests: [requestRow],
			})
			.mockImplementationOnce(() => modeSwitchLoad.promise);

		render(
			<IntroductionsPage
				canUseDemoMode={true}
				canWriteIntroductions={true}
				initialDemoMode={false}
				initialOpenOnly={true}
				initialRequestId={undefined}
				initialRequests={[requestRow]}
			/>,
		);

		expect(await screen.findByText("Requester One")).toBeTruthy();

		fireEvent.click(screen.getByRole("checkbox", { name: "Demo Mode" }));

		expect(screen.queryByText("Requester One")).toBeNull();
		expect(
			await screen.findByText("Loading introduction requests..."),
		).toBeTruthy();
	});

	it("ignores stale request detail responses after switching data source mode", async () => {
		const pendingDetail =
			createDeferred<
				Awaited<ReturnType<typeof getIntroductionRequestDetailAction>>
			>();
		mockedGetDetail.mockImplementationOnce(() => pendingDetail.promise);

		render(
			<IntroductionsPage
				canUseDemoMode={true}
				canWriteIntroductions={true}
				initialDemoMode={false}
				initialOpenOnly={true}
				initialRequestId={undefined}
				initialRequests={[requestRow]}
			/>,
		);

		fireEvent.click(await screen.findByText("Requester One"));

		await waitFor(() => {
			expect(mockedGetDetail).toHaveBeenCalledTimes(1);
		});

		fireEvent.click(screen.getByRole("checkbox", { name: "Demo Mode" }));

		await act(async () => {
			pendingDetail.resolve({
				success: true,
				detail: requestDetail,
			});
			await pendingDetail.promise;
		});

		expect(screen.queryByText("Raw Message")).toBeNull();
		expect(screen.queryByText("Requester Profile")).toBeNull();
	});

	it("loads demo users when opening the create-demo-request dialog", async () => {
		render(
			<IntroductionsPage
				canUseDemoMode={true}
				canWriteIntroductions={true}
				initialDemoMode={true}
				initialOpenOnly={true}
				initialRequestId={undefined}
				initialRequests={[requestRow]}
			/>,
		);

		fireEvent.click(
			await screen.findByRole("button", { name: "Create Demo Request" }),
		);

		await waitFor(() => {
			expect(mockedListDemoUsers).toHaveBeenCalled();
		});

		expect(
			await screen.findByText("Demo User One (demo-user-1@example.com)"),
		).toBeTruthy();
	});
});
