import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetEnrichedProfile = vi.fn();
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

vi.mock("@/app/admin/actions/auth-utils", () => ({
	withAdminAction: (
		options: { permissionKey: string; fallbackError: string },
		action: () => Promise<unknown>,
	) => mockWithAdminAction(options, action),
}));

describe("getExternalUserDetail", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockWithAdminAction.mockImplementation(async (_options, action) => {
			const result = await action();
			return { success: true, ...result };
		});
	});

	it("returns enriched fields for the provided external ref", async () => {
		const enrichedFields = {
			"Favorite Event": "Private dinners",
			"Interest Area": "AI infrastructure",
		};
		mockGetEnrichedProfile.mockResolvedValue(enrichedFields);

		const { getExternalUserDetail } = await import(
			"@/app/admin/actions/invites/get-external-user-detail"
		);
		const result = await getExternalUserDetail({
			externalRef: "ext-ref-1" as never,
		});

		expect(result).toEqual({ success: true, enrichedFields });
		expect(mockGetEnrichedProfile).toHaveBeenCalledWith({
			externalRef: "ext-ref-1",
		});
	});

	it("returns null enriched fields when profile is unavailable", async () => {
		mockGetEnrichedProfile.mockResolvedValue(null);

		const { getExternalUserDetail } = await import(
			"@/app/admin/actions/invites/get-external-user-detail"
		);
		const result = await getExternalUserDetail({
			externalRef: "ext-ref-2" as never,
		});

		expect(result).toEqual({ success: true, enrichedFields: null });
	});

	it("uses INVITES_READ permission", async () => {
		mockGetEnrichedProfile.mockResolvedValue(null);

		const { getExternalUserDetail } = await import(
			"@/app/admin/actions/invites/get-external-user-detail"
		);
		await getExternalUserDetail({ externalRef: "ext-ref-3" as never });

		expect(mockWithAdminAction).toHaveBeenCalledWith(
			expect.objectContaining({
				permissionKey: "admin:invites:read",
				fallbackError: "Failed to load external user detail",
			}),
			expect.any(Function),
		);
	});
});
