import { describe, expect, it, vi } from "vitest";
import { createAdminPermissionCacheManager } from "@/modules/admin/application/cache/admin-permissions-cache-manager";
import type { AdminPermission } from "@/modules/admin/domain/permissions";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";

describe("createAdminPermissionCacheManager", () => {
	const createMockCacheGateway = (): CacheGateway & {
		get: ReturnType<typeof vi.fn>;
		set: ReturnType<typeof vi.fn>;
		delete: ReturnType<typeof vi.fn>;
	} => ({
		get: vi.fn().mockResolvedValue(null),
		set: vi.fn().mockResolvedValue(undefined),
		delete: vi.fn().mockResolvedValue(undefined),
	});

	describe("invalidateUserPermissions", () => {
		it("deletes permissions from cache using the correct policy", async () => {
			const mockCacheGateway = createMockCacheGateway();
			const cacheManager = createAdminPermissionCacheManager({
				cacheGateway: mockCacheGateway,
			});

			await cacheManager.invalidateUserPermissions("user-123");

			expect(mockCacheGateway.delete).toHaveBeenCalledTimes(1);
			expect(mockCacheGateway.delete).toHaveBeenCalledWith(
				expect.objectContaining({
					name: "admin.permissions.by_user",
				}),
				{ userId: "user-123" },
			);
		});

		it("handles different user ids", async () => {
			const mockCacheGateway = createMockCacheGateway();
			const cacheManager = createAdminPermissionCacheManager({
				cacheGateway: mockCacheGateway,
			});

			await cacheManager.invalidateUserPermissions("user-abc");
			await cacheManager.invalidateUserPermissions("user-xyz");

			expect(mockCacheGateway.delete).toHaveBeenCalledTimes(2);
			expect(mockCacheGateway.delete).toHaveBeenNthCalledWith(
				1,
				expect.objectContaining({
					name: "admin.permissions.by_user",
				}),
				{ userId: "user-abc" },
			);
			expect(mockCacheGateway.delete).toHaveBeenNthCalledWith(
				2,
				expect.objectContaining({
					name: "admin.permissions.by_user",
				}),
				{ userId: "user-xyz" },
			);
		});
	});

	describe("setUserPermissions", () => {
		it("stores permissions in cache using the correct policy", async () => {
			const mockCacheGateway = createMockCacheGateway();
			const cacheManager = createAdminPermissionCacheManager({
				cacheGateway: mockCacheGateway,
			});

			const permissions: AdminPermission[] = [
				{
					permissionKey: "admin:access:read",
					scope: { scopeType: "global" },
				},
			];

			await cacheManager.setUserPermissions(
				{ userId: "user-123" },
				permissions,
			);

			expect(mockCacheGateway.set).toHaveBeenCalledTimes(1);
			expect(mockCacheGateway.set).toHaveBeenCalledWith(
				expect.objectContaining({
					name: "admin.permissions.by_user",
				}),
				{ userId: "user-123" },
				permissions,
			);
		});

		it("stores multiple permissions", async () => {
			const mockCacheGateway = createMockCacheGateway();
			const cacheManager = createAdminPermissionCacheManager({
				cacheGateway: mockCacheGateway,
			});

			const permissions: AdminPermission[] = [
				{
					permissionKey: "admin:access:read",
					scope: { scopeType: "global" },
				},
				{
					permissionKey: "admin:users:write",
					scope: { scopeType: "org", scopeId: "org-1" },
				},
			];

			await cacheManager.setUserPermissions(
				{ userId: "user-456" },
				permissions,
			);

			expect(mockCacheGateway.set).toHaveBeenCalledWith(
				expect.objectContaining({
					name: "admin.permissions.by_user",
				}),
				{ userId: "user-456" },
				permissions,
			);
		});

		it("stores empty permissions array", async () => {
			const mockCacheGateway = createMockCacheGateway();
			const cacheManager = createAdminPermissionCacheManager({
				cacheGateway: mockCacheGateway,
			});

			await cacheManager.setUserPermissions({ userId: "user-789" }, []);

			expect(mockCacheGateway.set).toHaveBeenCalledWith(
				expect.objectContaining({
					name: "admin.permissions.by_user",
				}),
				{ userId: "user-789" },
				[],
			);
		});
	});
});
