import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NormalizedEmail } from "@/modules/kernel";
import { asUserId } from "@/modules/kernel/domain";
import type { E164PhoneNumber } from "@/modules/kernel/domain/phone";
import type { ExternalRef } from "@/modules/users";

const mockUpdateUser = vi.fn();
const mockListUsersPaginated = vi.fn();
const mockUpdateExternalUser = vi.fn();
const mockGetUserById = vi.fn();
const mockResetUserTotp = vi.fn();

vi.mock("@/app/composition/external-users", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@/app/composition/external-users")>();
	return {
		...actual,
		getExternalUserUseCases: () => ({
			resolveUserByPhone: vi.fn(),
			updateExternalUser: mockUpdateExternalUser,
			updateExternalInviteStatus: vi.fn(),
			listExternalUsers: vi.fn(),
			getFilterListOptions: vi.fn(),
		}),
	};
});

vi.mock("@/app/composition/users", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@/app/composition/users")>();
	return {
		...actual,
		getUserUseCases: () => ({
			updateUser: mockUpdateUser,
			getUserByEmail: vi.fn(),
			getUserByPhone: vi.fn(),
			getUserById: mockGetUserById,
			createUser: vi.fn(),
			listUsersPaginated: mockListUsersPaginated,
			resetUserTotp: mockResetUserTotp,
		}),
	};
});

vi.mock("@/app/composition/clock", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@/app/composition/clock")>();
	return {
		...actual,
		getDefaultClock: () => ({
			now: () => new Date(1000),
		}),
	};
});

const mockWithAdminAction = vi.fn();
vi.mock("@/app/admin/actions/auth-utils", () => ({
	withAdminAction: (
		options: { permissionKey: string; fallbackError: string },
		action: () => Promise<unknown>,
	) => mockWithAdminAction(options, action),
	assertAdminAuth: vi.fn().mockResolvedValue({ authorized: true }),
}));

describe("user management server actions", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("updateUser", () => {
		it("calls updateUser use case with provided params", async () => {
			const updatedUser = {
				id: asUserId("user-1"),
				name: "Updated",
				email: "updated@example.com" as NormalizedEmail,
				phone: "+15555551234" as E164PhoneNumber,
				kind: "internal",
			};
			mockUpdateUser.mockResolvedValue({
				user: updatedUser,
				externalFieldsChanged: true,
			});
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action();
				return { success: true, ...result };
			});

			const { updateUser } = await import("@/app/admin/actions/users");

			const result = await updateUser({
				id: asUserId("user-1"),
				email: "updated@example.com" as NormalizedEmail,
				phone: "+15555551234" as E164PhoneNumber,
			});

			expect(mockUpdateUser).toHaveBeenCalledWith({
				id: asUserId("user-1"),
				email: "updated@example.com",
				phone: "+15555551234",
				password: undefined,
			});
			expect(result).toEqual({
				success: true,
				user: { id: "user-1", email: "updated@example.com" },
				syncWarning: undefined,
			});
		});

		it("syncs external user when fields changed and returns success", async () => {
			const externalUser = {
				id: asUserId("ext-user-1"),
				name: "External User",
				email: "external@example.com" as NormalizedEmail,
				phone: "+15555559999" as E164PhoneNumber,
				kind: "external" as const,
				externalSource: "test-service",
				externalRef: "ext-ref-123" as ExternalRef,
			};
			mockUpdateUser.mockResolvedValue({
				user: externalUser,
				externalFieldsChanged: true,
			});
			mockUpdateExternalUser.mockResolvedValue({ outcome: "synced" });
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action();
				return { success: true, ...result };
			});

			const { updateUser } = await import("@/app/admin/actions/users");

			const result = await updateUser({
				id: asUserId("ext-user-1"),
				name: "External User",
			});

			expect(mockUpdateExternalUser).toHaveBeenCalledWith({
				name: "External User",
				email: "external@example.com",
				phone: "+15555559999",
				externalRef: "ext-ref-123" as ExternalRef,
				externalSource: "test-service",
			});
			expect(result).toEqual({
				success: true,
				user: { id: "ext-user-1", email: "external@example.com" },
				syncWarning: undefined,
			});
		});

		it("skips external sync when no external fields changed", async () => {
			const externalUser = {
				id: asUserId("ext-user-no-change"),
				name: "External User",
				email: "external@example.com" as NormalizedEmail,
				phone: "+15555559999" as E164PhoneNumber,
				kind: "external" as const,
				externalSource: "test-service",
				externalRef: "ext-ref-123" as ExternalRef,
			};
			mockUpdateUser.mockResolvedValue({
				user: externalUser,
				externalFieldsChanged: false,
			});
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action();
				return { success: true, ...result };
			});

			const { updateUser } = await import("@/app/admin/actions/users");

			const result = await updateUser({
				id: asUserId("ext-user-no-change"),
				name: "External User",
			});

			expect(mockUpdateExternalUser).not.toHaveBeenCalled();
			expect(result).toEqual({
				success: true,
				user: { id: "ext-user-no-change", email: "external@example.com" },
				syncWarning: undefined,
			});
		});

		it("returns syncWarning when external sync fails", async () => {
			const externalUser = {
				id: asUserId("ext-user-2"),
				name: "External User",
				email: "external2@example.com" as NormalizedEmail,
				phone: "+15555558888" as E164PhoneNumber,
				kind: "external" as const,
				externalSource: "test-service",
				externalRef: "ext-ref-456" as ExternalRef,
			};
			mockUpdateUser.mockResolvedValue({
				user: externalUser,
				externalFieldsChanged: true,
			});
			mockUpdateExternalUser.mockResolvedValue({ outcome: "failed" });
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action();
				return { success: true, ...result };
			});

			const { updateUser } = await import("@/app/admin/actions/users");

			const result = await updateUser({
				id: asUserId("ext-user-2"),
				name: "External User",
			});

			expect(mockUpdateExternalUser).toHaveBeenCalled();
			expect(result).toEqual({
				success: true,
				user: { id: "ext-user-2", email: "external2@example.com" },
				syncWarning:
					"User updated locally but failed to sync with external service. Manual re-sync may be required.",
			});
		});

		it("passes password to use case when provided", async () => {
			const updatedUser = {
				id: asUserId("user-2"),
				name: "Updated",
				email: "user@example.com" as NormalizedEmail,
				phone: "+15555551234" as E164PhoneNumber,
				kind: "internal",
			};
			mockUpdateUser.mockResolvedValue({
				user: updatedUser,
				externalFieldsChanged: false,
			});
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action();
				return { success: true, ...result };
			});

			const { updateUser } = await import("@/app/admin/actions/users");

			await updateUser({
				id: asUserId("user-2"),
				password: "newpassword123",
			});

			expect(mockUpdateUser).toHaveBeenCalledWith({
				id: asUserId("user-2"),
				email: undefined,
				phone: undefined,
				password: "newpassword123",
			});
		});

		it("returns error when withAdminAction fails", async () => {
			mockWithAdminAction.mockResolvedValue({
				success: false,
				error: "Unauthorized",
				code: "unauthorized",
			});

			const { updateUser } = await import("@/app/admin/actions/users");

			const result = await updateUser({
				id: asUserId("user-3"),
				email: "test@example.com" as NormalizedEmail,
			});

			expect(result).toEqual({
				success: false,
				error: "Unauthorized",
				code: "unauthorized",
			});
			expect(mockUpdateUser).not.toHaveBeenCalled();
		});

		it("uses USERS_WRITE permission key", async () => {
			mockWithAdminAction.mockResolvedValue({ success: true, user: {} });

			const { updateUser } = await import("@/app/admin/actions/users");

			await updateUser({
				id: asUserId("user-4"),
			});

			expect(mockWithAdminAction).toHaveBeenCalledWith(
				expect.objectContaining({
					permissionKey: "admin:users:write",
					fallbackError: "Failed to update user",
				}),
				expect.any(Function),
			);
		});
	});

	describe("resetUserPassword", () => {
		it("generates a random password and updates user", async () => {
			const internalUser = {
				id: asUserId("user-reset-1"),
				name: "Reset",
				email: "reset@example.com" as NormalizedEmail,
				phone: "+15555551234" as E164PhoneNumber,
				kind: "internal" as const,
			};
			mockGetUserById.mockResolvedValue(internalUser);
			mockUpdateUser.mockResolvedValue({
				user: internalUser,
				externalFieldsChanged: false,
			});
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action();
				return { success: true, ...result };
			});

			const { resetUserPassword } = await import("@/app/admin/actions/users");

			const result = await resetUserPassword(asUserId("user-reset-1"));

			expect(result.success).toBe(true);
			if (result.success) {
				expect(result.newPassword).toHaveLength(24);
			}
			expect(mockUpdateUser).toHaveBeenCalledWith({
				id: asUserId("user-reset-1"),
				password: expect.any(String),
			});
		});

		it("returns error for external users", async () => {
			const externalUser = {
				id: asUserId("user-external-1"),
				name: "External",
				email: "external@example.com" as NormalizedEmail,
				phone: "+15555551234" as E164PhoneNumber,
				kind: "external" as const,
				externalSource: "test-service",
				externalRef: "ext-ref-123" as ExternalRef,
			};
			mockGetUserById.mockResolvedValue(externalUser);
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				try {
					const result = await action();
					return { success: true, ...result };
				} catch (error) {
					return {
						success: false,
						error: error instanceof Error ? error.message : "Unknown error",
					};
				}
			});

			const { resetUserPassword } = await import("@/app/admin/actions/users");

			const result = await resetUserPassword(asUserId("user-external-1"));

			expect(result.success).toBe(false);
			if (!result.success) {
				expect(result.error).toBe("Cannot reset password for external users");
			}
			expect(mockUpdateUser).not.toHaveBeenCalled();
		});

		it("returns error when user not found", async () => {
			mockGetUserById.mockResolvedValue(null);
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				try {
					const result = await action();
					return { success: true, ...result };
				} catch (error) {
					return {
						success: false,
						error: error instanceof Error ? error.message : "Unknown error",
					};
				}
			});

			const { resetUserPassword } = await import("@/app/admin/actions/users");

			const result = await resetUserPassword(asUserId("non-existent"));

			expect(result.success).toBe(false);
			if (!result.success) {
				expect(result.error).toBe("User not found");
			}
			expect(mockUpdateUser).not.toHaveBeenCalled();
		});

		it("returns error when withAdminAction fails", async () => {
			mockWithAdminAction.mockResolvedValue({
				success: false,
				error: "Forbidden",
				code: "forbidden",
			});

			const { resetUserPassword } = await import("@/app/admin/actions/users");

			const result = await resetUserPassword(asUserId("user-reset-2"));

			expect(result).toEqual({
				success: false,
				error: "Forbidden",
				code: "forbidden",
			});
			expect(mockUpdateUser).not.toHaveBeenCalled();
		});

		it("uses USERS_WRITE permission key", async () => {
			mockWithAdminAction.mockResolvedValue({
				success: true,
				newPassword: "test",
			});

			const { resetUserPassword } = await import("@/app/admin/actions/users");

			await resetUserPassword(asUserId("user-reset-3"));

			expect(mockWithAdminAction).toHaveBeenCalledWith(
				expect.objectContaining({
					permissionKey: "admin:users:write",
					fallbackError: "Failed to reset password",
				}),
				expect.any(Function),
			);
		});
	});

	describe("resetUserTotp", () => {
		it("calls resetUserTotp use case and returns result", async () => {
			mockResetUserTotp.mockResolvedValue(true);
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action();
				return { success: true, ...result };
			});

			const { resetUserTotp } = await import("@/app/admin/actions/users");

			const result = await resetUserTotp(asUserId("user-totp-1"));

			expect(mockResetUserTotp).toHaveBeenCalledWith({
				userId: asUserId("user-totp-1"),
			});
			expect(result).toEqual({ success: true, updated: true });
		});

		it("returns false when user has no TOTP to reset", async () => {
			mockResetUserTotp.mockResolvedValue(false);
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action();
				return { success: true, ...result };
			});

			const { resetUserTotp } = await import("@/app/admin/actions/users");

			const result = await resetUserTotp(asUserId("user-no-totp"));

			expect(result).toEqual({ success: true, updated: false });
		});

		it("returns error when withAdminAction fails", async () => {
			mockWithAdminAction.mockResolvedValue({
				success: false,
				error: "Forbidden",
				code: "forbidden",
			});

			const { resetUserTotp } = await import("@/app/admin/actions/users");

			const result = await resetUserTotp(asUserId("user-totp-2"));

			expect(result).toEqual({
				success: false,
				error: "Forbidden",
				code: "forbidden",
			});
			expect(mockResetUserTotp).not.toHaveBeenCalled();
		});

		it("uses USERS_WRITE permission key", async () => {
			mockWithAdminAction.mockResolvedValue({
				success: true,
				updated: true,
			});

			const { resetUserTotp } = await import("@/app/admin/actions/users");

			await resetUserTotp(asUserId("user-totp-3"));

			expect(mockWithAdminAction).toHaveBeenCalledWith(
				expect.objectContaining({
					permissionKey: "admin:users:write",
					fallbackError: "Failed to reset TOTP",
				}),
				expect.any(Function),
			);
		});
	});

	describe("listUsers", () => {
		it("calls listUsersPaginated with provided params", async () => {
			const mockResult = {
				users: [
					{
						id: asUserId("user-1"),
						name: "User 1",
						email: "user1@example.com" as NormalizedEmail,
						phone: "+15555551234" as E164PhoneNumber,
						kind: "internal",
						isTotpEnabled: false,
						lastMessageAt: new Date(),
					},
				],
				total: 1,
			};
			mockListUsersPaginated.mockResolvedValue(mockResult);
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action();
				return { success: true, ...result };
			});

			const { listUsers } = await import("@/app/admin/actions/users");

			const result = await listUsers({ page: 2, limit: 10, search: "test" });

			expect(mockListUsersPaginated).toHaveBeenCalledWith({
				page: 2,
				limit: 10,
				search: "test",
			});
			expect(result).toEqual({
				success: true,
				...mockResult,
			});
		});

		it("uses default page and limit when not provided", async () => {
			const mockResult = { users: [], total: 0 };
			mockListUsersPaginated.mockResolvedValue(mockResult);
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action();
				return { success: true, ...result };
			});

			const { listUsers } = await import("@/app/admin/actions/users");

			await listUsers({});

			expect(mockListUsersPaginated).toHaveBeenCalledWith({
				page: 1,
				limit: 15,
			});
		});

		it("excludes search param when empty", async () => {
			const mockResult = { users: [], total: 0 };
			mockListUsersPaginated.mockResolvedValue(mockResult);
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action();
				return { success: true, ...result };
			});

			const { listUsers } = await import("@/app/admin/actions/users");

			await listUsers({ page: 1, limit: 10, search: "" });

			expect(mockListUsersPaginated).toHaveBeenCalledWith({
				page: 1,
				limit: 10,
			});
		});

		it("returns error when withAdminAction fails", async () => {
			mockWithAdminAction.mockResolvedValue({
				success: false,
				error: "Unauthorized",
				code: "unauthorized",
			});

			const { listUsers } = await import("@/app/admin/actions/users");

			const result = await listUsers({ page: 1 });

			expect(result).toEqual({
				success: false,
				error: "Unauthorized",
				code: "unauthorized",
			});
			expect(mockListUsersPaginated).not.toHaveBeenCalled();
		});

		it("uses USERS_READ permission key", async () => {
			mockWithAdminAction.mockResolvedValue({
				success: true,
				users: [],
				total: 0,
			});

			const { listUsers } = await import("@/app/admin/actions/users");

			await listUsers({});

			expect(mockWithAdminAction).toHaveBeenCalledWith(
				expect.objectContaining({
					permissionKey: "admin:users:read",
					fallbackError: "Failed to list users",
				}),
				expect.any(Function),
			);
		});
	});
});
