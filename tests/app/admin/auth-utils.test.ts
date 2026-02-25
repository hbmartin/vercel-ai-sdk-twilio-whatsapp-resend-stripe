import { beforeEach, describe, expect, it, vi } from "vitest";
import { asUserId } from "@/modules/kernel/domain";
import { AppError } from "@/modules/kernel/domain/errors";

const mockAuth = vi.fn();
vi.mock("@/app/(auth)/auth", () => ({
	auth: () => mockAuth(),
}));

const mockAssertPermission = vi.fn();
vi.mock("@/app/composition/admin", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@/app/composition/admin")>();
	return {
		...actual,
		getAdminUseCases: () => ({
			assertPermission: mockAssertPermission,
		}),
	};
});

describe("auth-utils", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("assertAdminAuth", () => {
		it("returns authorized: false when no session", async () => {
			mockAuth.mockResolvedValue(null);

			const { assertAdminAuth } = await import(
				"@/app/admin/actions/auth-utils"
			);

			const result = await assertAdminAuth("admin:users:read");

			expect(result).toEqual({ authorized: false });
		});

		it("returns authorized: false when session has no user id", async () => {
			mockAuth.mockResolvedValue({ user: {} });

			const { assertAdminAuth } = await import(
				"@/app/admin/actions/auth-utils"
			);

			const result = await assertAdminAuth("admin:users:read");

			expect(result).toEqual({ authorized: false });
		});

		it("returns authorized: true with session when permission check passes", async () => {
			mockAuth.mockResolvedValue({
				user: { id: "user-123", email: "admin@example.com" },
			});
			mockAssertPermission.mockResolvedValue(undefined);

			const { assertAdminAuth } = await import(
				"@/app/admin/actions/auth-utils"
			);

			const result = await assertAdminAuth("admin:users:read");

			expect(result).toEqual({
				authorized: true,
				session: {
					userId: asUserId("user-123"),
					email: "admin@example.com",
				},
			});
		});

		it("returns authorized: false when permission check fails", async () => {
			mockAuth.mockResolvedValue({
				user: { id: "user-123", email: "user@example.com" },
			});
			mockAssertPermission.mockRejectedValue(new Error("Permission denied"));

			const { assertAdminAuth } = await import(
				"@/app/admin/actions/auth-utils"
			);

			const result = await assertAdminAuth("admin:users:read");

			expect(result).toEqual({ authorized: false });
		});

		it("calls assertPermission with correct parameters", async () => {
			mockAuth.mockResolvedValue({
				user: { id: "user-456", email: "admin@example.com" },
			});
			mockAssertPermission.mockResolvedValue(undefined);

			const { assertAdminAuth } = await import(
				"@/app/admin/actions/auth-utils"
			);

			await assertAdminAuth("admin:chats:read");

			expect(mockAssertPermission).toHaveBeenCalledWith({
				actorUserId: asUserId("user-456"),
				permissionKey: "admin:chats:read",
				scope: { scopeType: "global" },
			});
		});
	});

	describe("withAdminAction", () => {
		it("returns unauthorized when no session", async () => {
			mockAuth.mockResolvedValue(null);

			const { withAdminAction } = await import(
				"@/app/admin/actions/auth-utils"
			);

			const result = await withAdminAction(
				{
					permissionKey: "admin:users:read",
					fallbackError: "Failed",
				},
				async () => ({ data: "test" }),
			);

			expect(result).toEqual({
				success: false,
				error: "Unauthorized",
				code: "unauthorized",
			});
		});

		it("returns unauthorized when session has no user id", async () => {
			mockAuth.mockResolvedValue({ user: { email: "test@example.com" } });

			const { withAdminAction } = await import(
				"@/app/admin/actions/auth-utils"
			);

			const result = await withAdminAction(
				{
					permissionKey: "admin:users:read",
					fallbackError: "Failed",
				},
				async () => ({ data: "test" }),
			);

			expect(result).toEqual({
				success: false,
				error: "Unauthorized",
				code: "unauthorized",
			});
		});

		it("returns unauthorized when session has no email", async () => {
			mockAuth.mockResolvedValue({ user: { id: "user-123" } });

			const { withAdminAction } = await import(
				"@/app/admin/actions/auth-utils"
			);

			const result = await withAdminAction(
				{
					permissionKey: "admin:users:read",
					fallbackError: "Failed",
				},
				async () => ({ data: "test" }),
			);

			expect(result).toEqual({
				success: false,
				error: "Unauthorized",
				code: "unauthorized",
			});
		});

		it("returns success with action result when authorized", async () => {
			mockAuth.mockResolvedValue({
				user: { id: "user-123", email: "admin@example.com" },
			});
			mockAssertPermission.mockResolvedValue(undefined);

			const { withAdminAction } = await import(
				"@/app/admin/actions/auth-utils"
			);

			const result = await withAdminAction(
				{
					permissionKey: "admin:users:read",
					fallbackError: "Failed",
				},
				async () => ({ data: "test-data" }),
			);

			expect(result).toEqual({
				success: true,
				data: "test-data",
			});
		});

		it("supports synchronous action callbacks", async () => {
			mockAuth.mockResolvedValue({
				user: { id: "user-321", email: "admin@example.com" },
			});
			mockAssertPermission.mockResolvedValue(undefined);

			const { withAdminAction } = await import(
				"@/app/admin/actions/auth-utils"
			);

			const result = await withAdminAction(
				{
					permissionKey: "admin:users:read",
					fallbackError: "Failed",
				},
				() => ({ data: "sync-result" }),
			);

			expect(result).toEqual({
				success: true,
				data: "sync-result",
			});
		});

		it("passes session to action function", async () => {
			mockAuth.mockResolvedValue({
				user: { id: "user-789", email: "admin@example.com" },
			});
			mockAssertPermission.mockResolvedValue(undefined);

			const { withAdminAction } = await import(
				"@/app/admin/actions/auth-utils"
			);

			const actionFn = vi.fn().mockResolvedValue({ done: true });

			await withAdminAction(
				{
					permissionKey: "admin:users:read",
					fallbackError: "Failed",
				},
				actionFn,
			);

			expect(actionFn).toHaveBeenCalledWith({
				userId: asUserId("user-789"),
				email: "admin@example.com",
			});
		});

		it("returns error with code when AppError is thrown", async () => {
			mockAuth.mockResolvedValue({
				user: { id: "user-123", email: "admin@example.com" },
			});
			mockAssertPermission.mockResolvedValue(undefined);

			const { withAdminAction } = await import(
				"@/app/admin/actions/auth-utils"
			);

			const result = await withAdminAction(
				{
					permissionKey: "admin:users:read",
					fallbackError: "Something failed",
				},
				async () => {
					throw new AppError({
						code: "custom:error",
						message: "Custom error message",
						category: "bad_request",
					});
				},
			);

			expect(result).toEqual({
				success: false,
				error: "Custom error message",
				code: "custom:error",
			});
		});

		it("returns error message for regular Error", async () => {
			mockAuth.mockResolvedValue({
				user: { id: "user-123", email: "admin@example.com" },
			});
			mockAssertPermission.mockResolvedValue(undefined);

			const { withAdminAction } = await import(
				"@/app/admin/actions/auth-utils"
			);

			const result = await withAdminAction(
				{
					permissionKey: "admin:users:read",
					fallbackError: "Something failed",
				},
				async () => {
					throw new Error("Regular error");
				},
			);

			expect(result).toEqual({
				success: false,
				error: "Regular error",
			});
		});

		it("returns fallback error for non-Error throws", async () => {
			mockAuth.mockResolvedValue({
				user: { id: "user-123", email: "admin@example.com" },
			});
			mockAssertPermission.mockResolvedValue(undefined);

			const { withAdminAction } = await import(
				"@/app/admin/actions/auth-utils"
			);

			const result = await withAdminAction(
				{
					permissionKey: "admin:users:read",
					fallbackError: "Default failure message",
				},
				async () => {
					throw "string error";
				},
			);

			expect(result).toEqual({
				success: false,
				error: "Default failure message",
			});
		});

		it("uses global scope by default", async () => {
			mockAuth.mockResolvedValue({
				user: { id: "user-123", email: "admin@example.com" },
			});
			mockAssertPermission.mockResolvedValue(undefined);

			const { withAdminAction } = await import(
				"@/app/admin/actions/auth-utils"
			);

			await withAdminAction(
				{
					permissionKey: "admin:users:read",
					fallbackError: "Failed",
				},
				async () => ({}),
			);

			expect(mockAssertPermission).toHaveBeenCalledWith(
				expect.objectContaining({
					scope: { scopeType: "global" },
				}),
			);
		});

		it("uses provided scope when specified", async () => {
			mockAuth.mockResolvedValue({
				user: { id: "user-123", email: "admin@example.com" },
			});
			mockAssertPermission.mockResolvedValue(undefined);

			const { withAdminAction } = await import(
				"@/app/admin/actions/auth-utils"
			);

			await withAdminAction(
				{
					permissionKey: "admin:chats:read",
					fallbackError: "Failed",
					scope: { scopeType: "chat", chatId: "chat-123" },
				},
				async () => ({}),
			);

			expect(mockAssertPermission).toHaveBeenCalledWith(
				expect.objectContaining({
					scope: { scopeType: "chat", chatId: "chat-123" },
				}),
			);
		});

		it("returns error when permission assertion fails", async () => {
			mockAuth.mockResolvedValue({
				user: { id: "user-123", email: "user@example.com" },
			});
			mockAssertPermission.mockRejectedValue(
				new AppError({
					code: "forbidden:permission",
					message: "Permission denied",
					category: "forbidden",
				}),
			);

			const { withAdminAction } = await import(
				"@/app/admin/actions/auth-utils"
			);

			const result = await withAdminAction(
				{
					permissionKey: "admin:users:write",
					fallbackError: "Failed",
				},
				async () => ({ shouldNotRun: true }),
			);

			expect(result).toEqual({
				success: false,
				error: "Permission denied",
				code: "forbidden:permission",
			});
		});
	});
});
