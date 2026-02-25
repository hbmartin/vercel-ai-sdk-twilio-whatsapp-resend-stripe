import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_PAGE_SIZE } from "@/modules/admin";
import { normalizedEmailSchema } from "@/modules/kernel";
import { toE164PhoneNumber, toUserName } from "@/modules/kernel/domain";
import {
	asExternalRef,
	externalServiceIdSchema,
} from "@/modules/users/domain/external-service";

const mockListExternalUsersUseCase = vi.fn();
const mockGetFilterListOptionsUseCase = vi.fn();
const mockCreateInviteUseCase = vi.fn();
const mockListInvitesUseCase = vi.fn();
const mockRevokeInviteUseCase = vi.fn();
const mockGetUsersByExternalRefsUseCase = vi.fn();
const mockInvalidateUserByExternalRefCacheUseCase = vi.fn();
const mockWithAdminAction = vi.fn();
const mockGetAttioExternalUserAuthorityConfig = vi.fn();
const mockRequireMembershipUseCases = vi.fn();
const mockGetAppUrl = vi.fn();

vi.mock("@/app/composition/memberships", () => ({
	requireMembershipUseCases: () => mockRequireMembershipUseCases(),
}));

vi.mock("@/app/composition/external-users", () => ({
	getExternalUserUseCases: () => ({
		resolveUserByPhone: vi.fn(),
		updateExternalUser: vi.fn(),
		updateExternalInviteStatus: vi.fn(),
		listExternalUsers: mockListExternalUsersUseCase,
		getFilterListOptions: mockGetFilterListOptionsUseCase,
	}),
}));

vi.mock("@/app/composition/users", () => ({
	getUserUseCases: () => ({
		getUsersByExternalRefs: mockGetUsersByExternalRefsUseCase,
		invalidateUserByExternalRefCache:
			mockInvalidateUserByExternalRefCacheUseCase,
	}),
}));

vi.mock("@/modules/external-users/config/server", () => ({
	getAttioExternalUserAuthorityConfig: () =>
		mockGetAttioExternalUserAuthorityConfig(),
}));

vi.mock("@/app/admin/actions/auth-utils", () => ({
	withAdminAction: (
		options: { permissionKey: string; fallbackError: string },
		action: (session?: { userId: string }) => Promise<unknown>,
	) => mockWithAdminAction(options, action),
}));

vi.mock("@/modules/kernel/config/app-url", () => ({
	getAppUrl: () => mockGetAppUrl(),
}));

describe("invites actions", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockGetAttioExternalUserAuthorityConfig.mockReturnValue({
			apiKey: "attio-api-key",
		});
		mockCreateInviteUseCase.mockResolvedValue({
			invite: {
				id: "invite-1",
				token: "token-1",
			},
		});
		mockRequireMembershipUseCases.mockReturnValue({
			createInvite: mockCreateInviteUseCase,
			listInvites: mockListInvitesUseCase,
			revokeInvite: mockRevokeInviteUseCase,
		});
		mockGetUsersByExternalRefsUseCase.mockResolvedValue([]);
		mockInvalidateUserByExternalRefCacheUseCase.mockResolvedValue(undefined);
		mockWithAdminAction.mockImplementation(async (_options, action) => {
			const result = await action({ userId: "admin-1" });
			return { success: true, ...result };
		});
		mockGetAppUrl.mockReturnValue("https://example.com");
	});

	describe("listExternalUsers", () => {
		it("returns external users when authority is configured", async () => {
			mockListExternalUsersUseCase.mockResolvedValue({
				users: [
					{
						name: "Alice Smith",
						email: "alice@example.com",
						phone: "+15555550101",
						externalSource: "attio",
						externalRef: "attio-1",
					},
				],
				invitedExternalRefs: [],
				hasMore: false,
				nextOffset: 1,
				total: 1,
			});

			const { listExternalUsers } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			const result = await listExternalUsers({});

			expect(result).toEqual({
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
				invitedExternalRefs: [],
				hasMore: false,
				nextOffset: 1,
				total: 1,
				isExternalAuthorityConfigured: true,
			});
		});

		it("returns empty result when authority is not configured", async () => {
			mockGetAttioExternalUserAuthorityConfig.mockReturnValue(null);

			const { listExternalUsers } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			const result = await listExternalUsers({});

			expect(result).toEqual({
				success: true,
				users: [],
				invitedExternalRefs: [],
				hasMore: false,
				nextOffset: 0,
				total: 0,
				isExternalAuthorityConfigured: false,
			});
			expect(mockListExternalUsersUseCase).not.toHaveBeenCalled();
		});

		it("uses default limit and offset", async () => {
			mockListExternalUsersUseCase.mockResolvedValue({
				users: [],
				invitedExternalRefs: [],
				hasMore: false,
				nextOffset: 0,
				total: 0,
			});

			const { listExternalUsers } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			await listExternalUsers({});

			expect(mockListExternalUsersUseCase).toHaveBeenCalledWith({
				search: undefined,
				limit: ADMIN_PAGE_SIZE,
				offset: 0,
			});
		});

		it("passes through search, limit, and offset", async () => {
			mockListExternalUsersUseCase.mockResolvedValue({
				users: [],
				invitedExternalRefs: [],
				hasMore: false,
				nextOffset: 0,
				total: 0,
			});

			const { listExternalUsers } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			await listExternalUsers({
				search: "alice",
				limit: 25,
				offset: 50,
			});

			expect(mockListExternalUsersUseCase).toHaveBeenCalledWith({
				search: "alice",
				limit: 25,
				offset: 50,
			});
		});

		it("uses INVITES_READ permission and fallback message", async () => {
			mockListExternalUsersUseCase.mockResolvedValue({
				users: [],
				invitedExternalRefs: [],
				hasMore: false,
				nextOffset: 0,
				total: 0,
			});

			const { listExternalUsers } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			await listExternalUsers({});

			expect(mockWithAdminAction).toHaveBeenCalledWith(
				expect.objectContaining({
					permissionKey: "admin:invites:read",
					fallbackError: "Failed to list external users",
				}),
				expect.any(Function),
			);
		});

		it("omits total from result when use case returns hasMore without total", async () => {
			mockListExternalUsersUseCase.mockResolvedValue({
				users: [
					{
						name: "Alice Smith",
						email: "alice@example.com",
						phone: "+15555550101",
						externalSource: "attio",
						externalRef: "attio-1",
					},
				],
				invitedExternalRefs: [],
				hasMore: true,
				nextOffset: 25,
			});

			const { listExternalUsers } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			const result = await listExternalUsers({});

			expect(result).toEqual({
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
				invitedExternalRefs: [],
				hasMore: true,
				nextOffset: 25,
				isExternalAuthorityConfigured: true,
			});
			expect(result).not.toHaveProperty("total");
		});

		it("identifies invited users", async () => {
			mockListExternalUsersUseCase.mockResolvedValue({
				users: [
					{
						name: "Invited User",
						email: "invited@example.com",
						phone: "+15555550102",
						externalSource: "attio",
						externalRef: "attio-invited",
					},
					{
						name: "Uninvited User",
						email: "uninvited@example.com",
						phone: "+15555550103",
						externalSource: "attio",
						externalRef: "attio-uninvited",
					},
				],
				hasMore: false,
				nextOffset: 0,
				total: 2,
			});

			mockGetUsersByExternalRefsUseCase.mockResolvedValue([
				{
					id: "user-1",
					name: "Invited User",
					email: "invited@example.com",
					phone: "+15555550102",
					kind: "external",
					status: "active",
					externalSource: "attio",
					externalRef: "attio-invited",
					lastExternalVerificationAt: new Date("2026-01-01T00:00:00.000Z"),
				},
			]);

			const { listExternalUsers } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			const result = await listExternalUsers({});

			expect(result.invitedExternalRefs).toEqual(["attio::attio-invited"]);
			expect(result.users).toHaveLength(2);
			expect(mockGetUsersByExternalRefsUseCase).toHaveBeenCalledWith({
				externalSource: "attio",
				externalRefs: ["attio-invited", "attio-uninvited"],
			});
		});

		it("uses externalSource in invited identity matching", async () => {
			mockListExternalUsersUseCase.mockResolvedValue({
				users: [
					{
						name: "Attio User",
						email: "attio@example.com",
						phone: "+15555550102",
						externalSource: "attio",
						externalRef: "shared-ref",
					},
					{
						name: "CRM User",
						email: "crm@example.com",
						phone: "+15555550103",
						externalSource: "salesforce",
						externalRef: "shared-ref",
					},
				],
				hasMore: false,
				nextOffset: 0,
				total: 2,
			});

			mockGetUsersByExternalRefsUseCase
				.mockResolvedValueOnce([
					{
						id: "user-1",
						name: "Attio User",
						email: "attio@example.com",
						phone: "+15555550102",
						kind: "external",
						status: "active",
						externalSource: "attio",
						externalRef: "shared-ref",
						lastExternalVerificationAt: new Date("2026-01-01T00:00:00.000Z"),
					},
				])
				.mockResolvedValueOnce([]);

			const { listExternalUsers } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			const result = await listExternalUsers({});

			expect(result.invitedExternalRefs).toEqual(["attio::shared-ref"]);
			expect(mockGetUsersByExternalRefsUseCase).toHaveBeenNthCalledWith(1, {
				externalSource: "attio",
				externalRefs: ["shared-ref"],
			});
			expect(mockGetUsersByExternalRefsUseCase).toHaveBeenNthCalledWith(2, {
				externalSource: "salesforce",
				externalRefs: ["shared-ref"],
			});
		});
	});

	describe("createInvite", () => {
		it("forwards externalRef and externalSource to membership createInvite", async () => {
			const { createInvite } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			await createInvite({
				email: normalizedEmailSchema.parse("alice@example.com"),
				name: toUserName("Alice Smith"),
				phone: toE164PhoneNumber("+15555550101"),
				externalRef: asExternalRef("attio-1"),
				externalSource: externalServiceIdSchema.parse("attio"),
			});

			expect(mockCreateInviteUseCase).toHaveBeenCalledWith({
				email: "alice@example.com",
				name: "Alice Smith",
				phone: "+15555550101",
				createdBy: "admin-1",
				externalRef: "attio-1",
				externalSource: "attio",
				trialDaysOverride: undefined,
			});
		});

		it("forwards trialDaysOverride to membership createInvite", async () => {
			const { createInvite } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			await createInvite({
				email: normalizedEmailSchema.parse("alice@example.com"),
				name: toUserName("Alice Smith"),
				phone: toE164PhoneNumber("+15555550101"),
				externalRef: asExternalRef("attio-1"),
				externalSource: externalServiceIdSchema.parse("attio"),
				trialDaysOverride: 12,
			});

			expect(mockCreateInviteUseCase).toHaveBeenCalledWith(
				expect.objectContaining({
					trialDaysOverride: 12,
				}),
			);
		});

		it("rejects negative trialDaysOverride values", async () => {
			mockWithAdminAction.mockImplementationOnce(async (_options, action) => {
				try {
					const result = await action({ userId: "admin-1" });
					return { success: true, ...result };
				} catch (error) {
					const appError = error as { message?: string; code?: string };
					return {
						success: false,
						error: appError.message ?? "Failed to create invite",
						...(appError.code ? { code: appError.code } : {}),
					};
				}
			});

			const { createInvite } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			const result = await createInvite({
				email: normalizedEmailSchema.parse("alice@example.com"),
				name: toUserName("Alice Smith"),
				phone: toE164PhoneNumber("+15555550101"),
				externalRef: asExternalRef("attio-1"),
				externalSource: externalServiceIdSchema.parse("attio"),
				trialDaysOverride: -1,
			});

			expect(result).toMatchObject({
				success: false,
				code: "bad_request:validation",
			});
			expect(mockCreateInviteUseCase).not.toHaveBeenCalled();
		});

		it("rejects non-integer trialDaysOverride values", async () => {
			mockWithAdminAction.mockImplementationOnce(async (_options, action) => {
				try {
					const result = await action({ userId: "admin-1" });
					return { success: true, ...result };
				} catch (error) {
					const appError = error as { message?: string; code?: string };
					return {
						success: false,
						error: appError.message ?? "Failed to create invite",
						...(appError.code ? { code: appError.code } : {}),
					};
				}
			});

			const { createInvite } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			const result = await createInvite({
				email: normalizedEmailSchema.parse("alice@example.com"),
				name: toUserName("Alice Smith"),
				phone: toE164PhoneNumber("+15555550101"),
				externalRef: asExternalRef("attio-1"),
				externalSource: externalServiceIdSchema.parse("attio"),
				trialDaysOverride: 1.5,
			});

			expect(result).toMatchObject({
				success: false,
				code: "bad_request:validation",
			});
			expect(mockCreateInviteUseCase).not.toHaveBeenCalled();
		});

		it("uses INVITES_WRITE permission", async () => {
			const { createInvite } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			await createInvite({
				email: normalizedEmailSchema.parse("alice@example.com"),
				name: toUserName("Alice Smith"),
				phone: toE164PhoneNumber("+15555550101"),
				externalRef: asExternalRef("attio-1"),
				externalSource: externalServiceIdSchema.parse("attio"),
			});

			expect(mockWithAdminAction).toHaveBeenCalledWith(
				expect.objectContaining({
					permissionKey: "admin:invites:write",
					fallbackError: "Failed to create invite",
				}),
				expect.any(Function),
			);
		});

		it("invalidates external-ref cache after creating invite", async () => {
			const { createInvite } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			await createInvite({
				email: normalizedEmailSchema.parse("alice@example.com"),
				name: toUserName("Alice Smith"),
				phone: toE164PhoneNumber("+15555550101"),
				externalRef: asExternalRef("attio-1"),
				externalSource: externalServiceIdSchema.parse("attio"),
			});

			expect(mockInvalidateUserByExternalRefCacheUseCase).toHaveBeenCalledWith({
				externalSource: "attio",
				externalRef: "attio-1",
			});
		});

		it("returns warning when external status sync fails", async () => {
			mockCreateInviteUseCase.mockResolvedValue({
				invite: {
					id: "invite-1",
					token: "token-1",
				},
				warning: {
					code: "external_status_update_failed",
					message: "Invite created, but external status sync failed.",
				},
			});

			const { createInvite } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			const result = await createInvite({
				email: normalizedEmailSchema.parse("alice@example.com"),
				name: toUserName("Alice Smith"),
				phone: toE164PhoneNumber("+15555550101"),
				externalRef: asExternalRef("attio-1"),
				externalSource: externalServiceIdSchema.parse("attio"),
			});

			expect(result).toEqual({
				success: true,
				invite: {
					id: "invite-1",
					token: "token-1",
				},
				warning: {
					code: "external_status_update_failed",
					message: "Invite created, but external status sync failed.",
				},
			});
		});
	});

	describe("listInvites", () => {
		it("calls listInvites use case with provided params", async () => {
			mockListInvitesUseCase.mockResolvedValue({
				invites: [{ id: "invite-1", status: "pre_payment" }],
				total: 1,
			});

			const { listInvites } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			const result = await listInvites({
				search: "alice",
				status: "pre_payment",
				limit: 25,
				offset: 10,
			});

			expect(result).toEqual({
				success: true,
				invites: [{ id: "invite-1", status: "pre_payment" }],
				total: 1,
			});
			expect(mockListInvitesUseCase).toHaveBeenCalledWith({
				search: "alice",
				status: "pre_payment",
				limit: 25,
				offset: 10,
			});
		});

		it("uses default limit and offset when not provided", async () => {
			mockListInvitesUseCase.mockResolvedValue({
				invites: [],
				total: 0,
			});

			const { listInvites } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			await listInvites({});

			expect(mockListInvitesUseCase).toHaveBeenCalledWith({
				search: undefined,
				status: undefined,
				limit: 50,
				offset: 0,
			});
		});

		it("uses INVITES_READ permission", async () => {
			mockListInvitesUseCase.mockResolvedValue({
				invites: [],
				total: 0,
			});

			const { listInvites } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			await listInvites({});

			expect(mockWithAdminAction).toHaveBeenCalledWith(
				expect.objectContaining({
					permissionKey: "admin:invites:read",
					fallbackError: "Failed to list invites",
				}),
				expect.any(Function),
			);
		});
	});

	describe("revokeInvite", () => {
		it("calls revokeInvite use case with invite id", async () => {
			mockRevokeInviteUseCase.mockResolvedValue(undefined);

			const { revokeInvite } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			const result = await revokeInvite({ inviteId: "invite-1" });

			expect(result).toEqual({ success: true });
			expect(mockRevokeInviteUseCase).toHaveBeenCalledWith({
				inviteId: "invite-1",
			});
		});

		it("uses INVITES_WRITE permission", async () => {
			mockRevokeInviteUseCase.mockResolvedValue(undefined);

			const { revokeInvite } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			await revokeInvite({ inviteId: "invite-1" });

			expect(mockWithAdminAction).toHaveBeenCalledWith(
				expect.objectContaining({
					permissionKey: "admin:invites:write",
					fallbackError: "Failed to revoke invite",
				}),
				expect.any(Function),
			);
		});
	});

	describe("copyInviteLink", () => {
		it("returns invite URL using base url and token", async () => {
			const { copyInviteLink } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			const result = await copyInviteLink({ token: "my-token-123" });

			expect(result).toEqual({
				success: true,
				url: "https://example.com/invite/my-token-123",
			});
		});

		it("uses INVITES_READ permission", async () => {
			const { copyInviteLink } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			await copyInviteLink({ token: "my-token-123" });

			expect(mockWithAdminAction).toHaveBeenCalledWith(
				expect.objectContaining({
					permissionKey: "admin:invites:read",
					fallbackError: "Failed to generate invite link",
				}),
				expect.any(Function),
			);
		});
	});

	describe("getFilterListOptions", () => {
		it("returns filter list options from external user use cases", async () => {
			const filterOptions = {
				attributeId: "attr-1",
				attributeSlug: "target",
				statuses: [{ id: "status-1", title: "Active" }],
			};
			mockGetFilterListOptionsUseCase.mockResolvedValue(filterOptions);

			const { getFilterListOptions } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			const result = await getFilterListOptions();

			expect(result).toEqual({
				success: true,
				filterListOptions: filterOptions,
			});
		});

		it("returns undefined when no options available", async () => {
			mockGetFilterListOptionsUseCase.mockResolvedValue(undefined);

			const { getFilterListOptions } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			const result = await getFilterListOptions();

			expect(result).toEqual({
				success: true,
				filterListOptions: undefined,
			});
		});

		it("uses INVITES_READ permission", async () => {
			mockGetFilterListOptionsUseCase.mockResolvedValue(undefined);

			const { getFilterListOptions } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			await getFilterListOptions();

			expect(mockWithAdminAction).toHaveBeenCalledWith(
				expect.objectContaining({
					permissionKey: "admin:invites:read",
					fallbackError: "Failed to get filter list options",
				}),
				expect.any(Function),
			);
		});
	});

	describe("listExternalUsers with status params", () => {
		it("passes statusId and statusAttributeSlug when provided", async () => {
			mockListExternalUsersUseCase.mockResolvedValue({
				users: [],
				invitedExternalRefs: [],
				hasMore: false,
				nextOffset: 0,
				total: 0,
			});

			const { listExternalUsers } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			await listExternalUsers({
				statusId: "status-1",
				statusAttributeSlug: "target",
			});

			expect(mockListExternalUsersUseCase).toHaveBeenCalledWith({
				limit: ADMIN_PAGE_SIZE,
				offset: 0,
				statusId: "status-1",
				statusAttributeSlug: "target",
			});
		});

		it("passes statusAttributeSlug independently of statusId", async () => {
			mockListExternalUsersUseCase.mockResolvedValue({
				users: [],
				invitedExternalRefs: [],
				hasMore: false,
				nextOffset: 0,
			});

			const { listExternalUsers } = await import(
				"@/app/admin/actions/invites/invites-actions"
			);

			await listExternalUsers({
				statusAttributeSlug: "target",
			});

			expect(mockListExternalUsersUseCase).toHaveBeenCalledWith({
				limit: ADMIN_PAGE_SIZE,
				offset: 0,
				statusAttributeSlug: "target",
			});
		});
	});
});
