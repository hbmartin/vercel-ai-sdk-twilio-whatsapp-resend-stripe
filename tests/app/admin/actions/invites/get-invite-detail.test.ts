import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetUserById = vi.fn();
const mockGetEnrichedProfile = vi.fn();
const mockWithAdminAction = vi.fn();

vi.mock("@/app/composition/users", () => ({
	getUserUseCases: () => ({
		getUserById: mockGetUserById,
		createUser: vi.fn(),
		getUserByEmail: vi.fn(),
		getAuthCredentialsByEmail: vi.fn(),
		getAuthCredentialsById: vi.fn(),
		getUserByExternalRef: vi.fn(),
		getUsersByExternalRefs: vi.fn(),
		invalidateUserByExternalRefCache: vi.fn(),
		getUserByPhone: vi.fn(),
		updateUser: vi.fn(),
		deleteUser: vi.fn(),
		authenticateSession: vi.fn(),
		listUsersPaginated: vi.fn(),
		setUserTotp: vi.fn(),
		verifyUserTotp: vi.fn(),
		resetUserTotp: vi.fn(),
	}),
}));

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

describe("getInviteDetail", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockWithAdminAction.mockImplementation(async (_options, action) => {
			const result = await action();
			return { success: true, ...result };
		});
	});

	it("returns enriched fields for an external user", async () => {
		const enrichedFields = {
			"Job Title": "CTO",
			Company: "Acme Corp",
			Industry: "Technology",
		};
		mockGetUserById.mockResolvedValue({
			id: "user-1",
			kind: "external",
			externalRef: "ext-ref-1",
			externalSource: "attio",
		});
		mockGetEnrichedProfile.mockResolvedValue(enrichedFields);

		const { getInviteDetail } = await import(
			"@/app/admin/actions/invites/get-invite-detail"
		);
		const result = await getInviteDetail({ userId: "user-1" as never });

		expect(result).toEqual({ success: true, enrichedFields });
		expect(mockGetUserById).toHaveBeenCalledWith({ id: "user-1" });
		expect(mockGetEnrichedProfile).toHaveBeenCalledWith({
			externalRef: "ext-ref-1",
		});
	});

	it("returns null enrichedFields for an internal user", async () => {
		mockGetUserById.mockResolvedValue({
			id: "user-2",
			kind: "internal",
		});

		const { getInviteDetail } = await import(
			"@/app/admin/actions/invites/get-invite-detail"
		);
		const result = await getInviteDetail({ userId: "user-2" as never });

		expect(result).toEqual({ success: true, enrichedFields: null });
		expect(mockGetEnrichedProfile).not.toHaveBeenCalled();
	});

	it("returns null enrichedFields when user is not found", async () => {
		mockGetUserById.mockResolvedValue(undefined);

		const { getInviteDetail } = await import(
			"@/app/admin/actions/invites/get-invite-detail"
		);
		const result = await getInviteDetail({ userId: "missing" as never });

		expect(result).toEqual({ success: true, enrichedFields: null });
		expect(mockGetEnrichedProfile).not.toHaveBeenCalled();
	});

	it("returns null enrichedFields when enriched profile is null", async () => {
		mockGetUserById.mockResolvedValue({
			id: "user-3",
			kind: "external",
			externalRef: "ext-ref-3",
			externalSource: "attio",
		});
		mockGetEnrichedProfile.mockResolvedValue(null);

		const { getInviteDetail } = await import(
			"@/app/admin/actions/invites/get-invite-detail"
		);
		const result = await getInviteDetail({ userId: "user-3" as never });

		expect(result).toEqual({ success: true, enrichedFields: null });
	});

	it("uses INVITES_READ permission", async () => {
		mockGetUserById.mockResolvedValue(undefined);

		const { getInviteDetail } = await import(
			"@/app/admin/actions/invites/get-invite-detail"
		);
		await getInviteDetail({ userId: "user-1" as never });

		expect(mockWithAdminAction).toHaveBeenCalledWith(
			expect.objectContaining({
				permissionKey: "admin:invites:read",
				fallbackError: "Failed to load invite detail",
			}),
			expect.any(Function),
		);
	});
});
