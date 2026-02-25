import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OnboardingSimulationDialog } from "@/components/admin/invites/onboarding-simulation-dialog";

const mockRunSimulationTurn = vi.fn();

vi.mock("@/app/admin/actions/invites/invites-actions", () => ({
	runOnboardingSimulationTurn: (...args: unknown[]) =>
		mockRunSimulationTurn(...args),
	copyInviteLink: vi.fn(),
	createInvite: vi.fn(),
	getExternalUserDetail: vi.fn(),
	getFilterListOptions: vi.fn(),
	getInviteDetail: vi.fn(),
	listExternalUsers: vi.fn(),
	listInvites: vi.fn(),
	revokeInvite: vi.fn(),
}));

const testUser = {
	name: "Alice Smith",
	email: "alice@example.com",
	phone: "+15555550101",
	externalSource: "attio",
	externalRef: "attio-1",
} as const;

describe("OnboardingSimulationDialog", () => {
	beforeEach(() => {
		mockRunSimulationTurn.mockReset();
	});

	it("renders dialog with user info when open", () => {
		render(
			<OnboardingSimulationDialog
				externalUser={testUser}
				onClose={vi.fn()}
				open={true}
			/>,
		);

		expect(screen.getByText("Simulate Onboarding")).toBeTruthy();
		expect(
			screen.getByText(
				"Simulating onboarding for Alice Smith (alice@example.com)",
			),
		).toBeTruthy();
	});

	it("does not render content when closed", () => {
		render(
			<OnboardingSimulationDialog
				externalUser={testUser}
				onClose={vi.fn()}
				open={false}
			/>,
		);

		expect(screen.queryByText("Simulate Onboarding")).toBeNull();
	});

	it("shows empty state message when no messages", () => {
		render(
			<OnboardingSimulationDialog
				externalUser={testUser}
				onClose={vi.fn()}
				open={true}
			/>,
		);

		expect(
			screen.getByText("Send a message to start the onboarding simulation."),
		).toBeTruthy();
	});

	it("sends message and shows AI reply", async () => {
		mockRunSimulationTurn.mockResolvedValue({
			success: true,
			result: { outcome: "reply", text: "Hello! Let me get to know you." },
		});

		render(
			<OnboardingSimulationDialog
				externalUser={testUser}
				onClose={vi.fn()}
				open={true}
			/>,
		);

		const input = screen.getByPlaceholderText("Type a message...");
		fireEvent.change(input, { target: { value: "Hi there" } });
		fireEvent.click(screen.getByRole("button", { name: "" }));

		await waitFor(() => {
			expect(screen.getByText("Hi there")).toBeTruthy();
			expect(screen.getByText("Hello! Let me get to know you.")).toBeTruthy();
		});

		expect(mockRunSimulationTurn).toHaveBeenCalledWith({
			target: {
				name: "Alice Smith",
				email: "alice@example.com",
				externalRef: "attio-1",
				externalSource: "attio",
			},
			transcript: [{ role: "user", content: "Hi there" }],
			enrichedFields: undefined,
		});
	});

	it("shows completion summary when simulation completes", async () => {
		mockRunSimulationTurn.mockResolvedValue({
			success: true,
			result: {
				outcome: "completed",
				text: "Welcome aboard!",
				resultId: "result-123",
				summary: "Test member summary",
				profile: { industryExpertise: ["tech"] },
			},
		});

		render(
			<OnboardingSimulationDialog
				externalUser={testUser}
				onClose={vi.fn()}
				open={true}
			/>,
		);

		const input = screen.getByPlaceholderText("Type a message...");
		fireEvent.change(input, { target: { value: "Complete me" } });
		fireEvent.click(screen.getByRole("button", { name: "" }));

		await waitFor(() => {
			expect(screen.getByText("Onboarding Complete")).toBeTruthy();
		});

		expect(screen.getByText("Welcome aboard!")).toBeTruthy();
		expect(screen.getByText("result-123")).toBeTruthy();
		expect(screen.getByText("Test member summary")).toBeTruthy();
	});

	it("shows error state on failure", async () => {
		mockRunSimulationTurn.mockResolvedValue({
			success: false,
			error: "Something went wrong",
		});

		render(
			<OnboardingSimulationDialog
				externalUser={testUser}
				onClose={vi.fn()}
				open={true}
			/>,
		);

		const input = screen.getByPlaceholderText("Type a message...");
		fireEvent.change(input, { target: { value: "Trigger error" } });
		fireEvent.click(screen.getByRole("button", { name: "" }));

		await waitFor(() => {
			expect(screen.getByText("Something went wrong")).toBeTruthy();
		});
	});

	it("recovers from error state after dismissing", async () => {
		mockRunSimulationTurn.mockResolvedValueOnce({
			success: false,
			error: "Transient failure",
		});

		render(
			<OnboardingSimulationDialog
				externalUser={testUser}
				onClose={vi.fn()}
				open={true}
			/>,
		);

		const input = screen.getByPlaceholderText("Type a message...");
		fireEvent.change(input, { target: { value: "Trigger error" } });
		fireEvent.click(screen.getByRole("button", { name: "" }));

		await waitFor(() => {
			expect(screen.getByText("Transient failure")).toBeTruthy();
		});

		fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

		await waitFor(() => {
			expect(screen.queryByText("Transient failure")).toBeNull();
		});

		expect(screen.getByPlaceholderText("Type a message...")).toBeTruthy();
	});

	it("passes enrichedFields from server response on subsequent turns", async () => {
		const enrichedFields = { Location: "New York" };
		mockRunSimulationTurn
			.mockResolvedValueOnce({
				success: true,
				result: { outcome: "reply", text: "First reply" },
				enrichedFields,
			})
			.mockResolvedValueOnce({
				success: true,
				result: { outcome: "reply", text: "Second reply" },
				enrichedFields,
			});

		render(
			<OnboardingSimulationDialog
				externalUser={testUser}
				onClose={vi.fn()}
				open={true}
			/>,
		);

		const input = screen.getByPlaceholderText("Type a message...");
		fireEvent.change(input, { target: { value: "Hello" } });
		fireEvent.click(screen.getByRole("button", { name: "" }));

		await waitFor(() => {
			expect(screen.getByText("First reply")).toBeTruthy();
		});

		fireEvent.change(input, { target: { value: "Follow up" } });
		fireEvent.click(screen.getByRole("button", { name: "" }));

		await waitFor(() => {
			expect(screen.getByText("Second reply")).toBeTruthy();
		});

		expect(mockRunSimulationTurn).toHaveBeenLastCalledWith(
			expect.objectContaining({
				enrichedFields,
			}),
		);
	});
});
