import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetEnrichedProfile = vi.fn();
const mockRunSimulationTurn = vi.fn();
const mockWithAdminAction = vi.fn();

vi.mock("@/app/composition/external-users", () => ({
	getExternalUserUseCases: () => ({
		getEnrichedProfile: mockGetEnrichedProfile,
		resolveUserByPhone: vi.fn(),
		updateExternalUser: vi.fn(),
		updateExternalInviteStatus: vi.fn(),
		listExternalUsers: vi.fn(),
		getFilterListOptions: vi.fn(),
	}),
}));

vi.mock("@/app/composition/onboarding-simulation", () => ({
	getOnboardingSimulationUseCases: () => ({
		runSimulationTurn: mockRunSimulationTurn,
	}),
}));

vi.mock("@/app/admin/actions/auth-utils", () => ({
	withAdminAction: (
		options: { permissionKey: string; fallbackError: string },
		action: () => Promise<unknown>,
	) => mockWithAdminAction(options, action),
}));

vi.mock("@/app/admin/actions/invites/logger", () => ({
	invitesActionLogger: {
		info: vi.fn(),
		error: vi.fn(),
		warn: vi.fn(),
		debug: vi.fn(),
	},
}));

vi.mock("@/modules/admin", () => ({
	PERMISSION_KEYS: {
		INVITES_WRITE: "admin:invites:write",
		INVITES_READ: "admin:invites:read",
	},
}));

const validInput = {
	target: {
		name: "Jane Doe",
		email: "jane@example.com",
		externalRef: "ext-ref-1" as never,
		externalSource: "attio" as never,
	},
	transcript: [{ role: "user" as const, content: "Hello!" }],
};

describe("runOnboardingSimulationTurn", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockWithAdminAction.mockImplementation(async (_options, action) => {
			const session = { userId: "admin-user-id", email: "admin@example.com" };
			const result = await action(session);
			return { success: true, ...result };
		});
	});

	it("uses INVITES_WRITE permission key", async () => {
		mockGetEnrichedProfile.mockResolvedValue(null);
		mockRunSimulationTurn.mockResolvedValue({
			outcome: "reply",
			text: "Hi there!",
		});

		const { runOnboardingSimulationTurn } = await import(
			"@/app/admin/actions/invites/run-onboarding-simulation-turn"
		);
		await runOnboardingSimulationTurn(validInput);

		expect(mockWithAdminAction).toHaveBeenCalledWith(
			expect.objectContaining({
				permissionKey: "admin:invites:write",
				fallbackError: "Failed to run onboarding simulation",
			}),
			expect.any(Function),
		);
	});

	it("fetches enriched profile on first turn when enrichedFields not provided", async () => {
		const enrichedFields = {
			"Favorite Event": "Private dinners",
			"Interest Area": "AI infrastructure",
		};
		mockGetEnrichedProfile.mockResolvedValue(enrichedFields);
		mockRunSimulationTurn.mockResolvedValue({
			outcome: "reply",
			text: "Nice to meet you!",
		});

		const { runOnboardingSimulationTurn } = await import(
			"@/app/admin/actions/invites/run-onboarding-simulation-turn"
		);
		const result = await runOnboardingSimulationTurn(validInput);

		expect(mockGetEnrichedProfile).toHaveBeenCalledWith({
			externalRef: "ext-ref-1",
		});
		expect(mockRunSimulationTurn).toHaveBeenCalledWith(
			expect.objectContaining({
				enrichedFields,
			}),
		);
		expect(result).toEqual({
			success: true,
			result: { outcome: "reply", text: "Nice to meet you!" },
			enrichedFields,
		});
	});

	it("passes through result from simulation use case", async () => {
		mockGetEnrichedProfile.mockResolvedValue(null);
		const simulationResult = {
			outcome: "completed" as const,
			text: "Your profile is set!",
			resultId: "result-123" as never,
			summary: "Likes AI and dinners",
			profile: { interests: ["AI"] },
		};
		mockRunSimulationTurn.mockResolvedValue(simulationResult);

		const { runOnboardingSimulationTurn } = await import(
			"@/app/admin/actions/invites/run-onboarding-simulation-turn"
		);
		const result = await runOnboardingSimulationTurn(validInput);

		expect(result).toEqual({
			success: true,
			result: simulationResult,
			enrichedFields: undefined,
		});
	});

	it("handles validation errors for invalid input", async () => {
		mockWithAdminAction.mockImplementation(async (_options, action) => {
			const session = { userId: "admin-user-id", email: "admin@example.com" };
			try {
				const result = await action(session);
				return { success: true, ...result };
			} catch (error: unknown) {
				const err = error as { name: string; message: string };
				return { success: false, error: err.message };
			}
		});

		const { runOnboardingSimulationTurn } = await import(
			"@/app/admin/actions/invites/run-onboarding-simulation-turn"
		);
		const result = await runOnboardingSimulationTurn({
			target: {
				name: "",
				email: "not-an-email",
				externalRef: "" as never,
				externalSource: "" as never,
			},
			transcript: [],
		});

		expect(result).toEqual(expect.objectContaining({ success: false }));
		expect(mockRunSimulationTurn).not.toHaveBeenCalled();
	});

	it("calls runSimulationTurn with correct params", async () => {
		mockGetEnrichedProfile.mockResolvedValue(undefined);
		mockRunSimulationTurn.mockResolvedValue({
			outcome: "reply",
			text: "Tell me more",
		});

		const { runOnboardingSimulationTurn } = await import(
			"@/app/admin/actions/invites/run-onboarding-simulation-turn"
		);
		await runOnboardingSimulationTurn(validInput);

		expect(mockRunSimulationTurn).toHaveBeenCalledWith({
			adminUserId: "admin-user-id",
			target: {
				name: "Jane Doe",
				email: "jane@example.com",
				externalRef: "ext-ref-1",
				externalSource: "attio",
			},
			enrichedFields: undefined,
			transcript: [{ role: "user", content: "Hello!" }],
		});
	});

	it("skips enriched profile fetch when enrichedFields are provided", async () => {
		const providedFields = { Location: "San Francisco" };
		mockRunSimulationTurn.mockResolvedValue({
			outcome: "reply",
			text: "Got it!",
		});

		const { runOnboardingSimulationTurn } = await import(
			"@/app/admin/actions/invites/run-onboarding-simulation-turn"
		);
		await runOnboardingSimulationTurn({
			...validInput,
			enrichedFields: providedFields,
		});

		expect(mockGetEnrichedProfile).not.toHaveBeenCalled();
		expect(mockRunSimulationTurn).toHaveBeenCalledWith(
			expect.objectContaining({
				enrichedFields: providedFields,
			}),
		);
	});

	it("skips enriched profile fetch when transcript has more than one message", async () => {
		mockRunSimulationTurn.mockResolvedValue({
			outcome: "reply",
			text: "Continuing...",
		});

		const { runOnboardingSimulationTurn } = await import(
			"@/app/admin/actions/invites/run-onboarding-simulation-turn"
		);
		await runOnboardingSimulationTurn({
			...validInput,
			transcript: [
				{ role: "user" as const, content: "Hello!" },
				{ role: "assistant" as const, content: "Hi there!" },
				{ role: "user" as const, content: "I like AI" },
			],
		});

		expect(mockGetEnrichedProfile).not.toHaveBeenCalled();
	});

	it("proceeds without enrichment when getEnrichedProfile throws", async () => {
		mockGetEnrichedProfile.mockRejectedValue(new Error("Profile service down"));
		mockRunSimulationTurn.mockResolvedValue({
			outcome: "reply",
			text: "Tell me about yourself",
		});

		const { runOnboardingSimulationTurn } = await import(
			"@/app/admin/actions/invites/run-onboarding-simulation-turn"
		);
		const result = await runOnboardingSimulationTurn(validInput);

		expect(result).toEqual({
			success: true,
			result: { outcome: "reply", text: "Tell me about yourself" },
			enrichedFields: undefined,
		});
		expect(mockRunSimulationTurn).toHaveBeenCalledWith(
			expect.objectContaining({
				enrichedFields: undefined,
			}),
		);
	});
});
