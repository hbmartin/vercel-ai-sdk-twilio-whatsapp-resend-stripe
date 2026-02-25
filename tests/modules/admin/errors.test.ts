import { describe, expect, it } from "vitest";
import {
	AdminOverrideReleaseFailedError,
	BootstrapRefusedError,
	CannotRevokeLastAccessManagerError,
	ExternalUserPermissionForbiddenError,
	InvalidPermissionKeyError,
	InvalidPermissionScopeError,
	PermissionDeniedError,
} from "@/modules/admin/domain/errors";
import { asChatId } from "@/modules/kernel/domain";
import { asUserId } from "@/modules/kernel/domain/ids";

describe("admin domain errors", () => {
	describe("PermissionDeniedError", () => {
		it("creates error with global scope", () => {
			const error = new PermissionDeniedError({
				actorUserId: asUserId("user-1"),
				permissionKey: "admin:users:read",
				scope: { scopeType: "global" },
			});

			expect(error.name).toBe("PermissionDeniedError");
			expect(error.code).toBe("forbidden:api");
			expect(error.message).toBe("Permission denied.");
			expect(error.category).toBe("forbidden");
			expect(error.details).toEqual({
				actorUserId: "user-1",
				permissionKey: "admin:users:read",
				scope: { scopeType: "global" },
			});
		});

		it("creates error with org scope", () => {
			const error = new PermissionDeniedError({
				actorUserId: asUserId("user-1"),
				permissionKey: "admin:users:write",
				scope: { scopeType: "org", scopeId: "org-123" },
			});

			expect(error.details).toEqual({
				actorUserId: "user-1",
				permissionKey: "admin:users:write",
				scope: { scopeType: "org", scopeId: "org-123" },
			});
		});

		it("creates error without scope", () => {
			const error = new PermissionDeniedError({
				actorUserId: asUserId("user-1"),
				permissionKey: "admin:access:read",
			});

			expect(error.details).toEqual({
				actorUserId: "user-1",
				permissionKey: "admin:access:read",
				scope: undefined,
			});
		});
	});

	describe("InvalidPermissionKeyError", () => {
		it("creates error with invalid permission key", () => {
			const error = new InvalidPermissionKeyError("invalid:key");

			expect(error.name).toBe("InvalidPermissionKeyError");
			expect(error.code).toBe("bad_request:api");
			expect(error.message).toBe("Invalid permission key.");
			expect(error.category).toBe("bad_request");
			expect(error.details).toEqual({ permissionKey: "invalid:key" });
		});
	});

	describe("InvalidPermissionScopeError", () => {
		it("creates error with scope type and id", () => {
			const error = new InvalidPermissionScopeError("unknown", "scope-123");

			expect(error.name).toBe("InvalidPermissionScopeError");
			expect(error.code).toBe("bad_request:api");
			expect(error.message).toBe("Invalid permission scope.");
			expect(error.category).toBe("bad_request");
			expect(error.details).toEqual({
				scopeType: "unknown",
				scopeId: "scope-123",
			});
		});

		it("creates error with undefined values", () => {
			const error = new InvalidPermissionScopeError(undefined, undefined);

			expect(error.details).toEqual({
				scopeType: undefined,
				scopeId: undefined,
			});
		});
	});

	describe("CannotRevokeLastAccessManagerError", () => {
		it("creates error with global scope", () => {
			const error = new CannotRevokeLastAccessManagerError(
				"admin:access:grant",
				{ scopeType: "global" },
			);

			expect(error.name).toBe("CannotRevokeLastAccessManagerError");
			expect(error.code).toBe("forbidden:api");
			expect(error.message).toBe(
				"Cannot revoke the last access manager permission.",
			);
			expect(error.category).toBe("forbidden");
			expect(error.details).toEqual({
				permissionKey: "admin:access:grant",
				scope: { scopeType: "global" },
			});
		});

		it("creates error with org scope", () => {
			const error = new CannotRevokeLastAccessManagerError(
				"admin:access:grant",
				{ scopeType: "org", scopeId: "org-456" },
			);

			expect(error.details).toEqual({
				permissionKey: "admin:access:grant",
				scope: { scopeType: "org", scopeId: "org-456" },
			});
		});

		it("creates error without scope", () => {
			const error = new CannotRevokeLastAccessManagerError(
				"admin:access:grant",
			);

			expect(error.details).toEqual({
				permissionKey: "admin:access:grant",
				scope: undefined,
			});
		});
	});

	describe("BootstrapRefusedError", () => {
		it("creates error with user count", () => {
			const error = new BootstrapRefusedError(5);

			expect(error.name).toBe("BootstrapRefusedError");
			expect(error.code).toBe("bad_request:api");
			expect(error.message).toBe(
				"Bootstrap refused because users already exist.",
			);
			expect(error.category).toBe("bad_request");
			expect(error.details).toEqual({ userCount: 5 });
		});

		it("creates error with zero user count", () => {
			const error = new BootstrapRefusedError(0);

			expect(error.details).toEqual({ userCount: 0 });
		});
	});

	describe("ExternalUserPermissionForbiddenError", () => {
		it("creates error with user id", () => {
			const error = new ExternalUserPermissionForbiddenError(
				asUserId("user-9"),
			);

			expect(error.name).toBe("ExternalUserPermissionForbiddenError");
			expect(error.code).toBe("admin.permissions.external_user_forbidden");
			expect(error.category).toBe("forbidden");
			expect(error.message).toBe(
				"External users cannot be assigned permissions",
			);
			expect(error.details).toEqual({ userId: "user-9" });
		});
	});

	describe("AdminOverrideReleaseFailedError", () => {
		it("creates error with chat id", () => {
			const error = new AdminOverrideReleaseFailedError(asChatId("chat-1"));

			expect(error.name).toBe("AdminOverrideReleaseFailedError");
			expect(error.code).toBe("admin.override_release_failed");
			expect(error.category).toBe("system");
			expect(error.message).toBe("Override was not released");
			expect(error.details).toEqual({ chatId: "chat-1" });
		});
	});
});
