import { describe, expect, it, vi } from "vitest";
import {
	type AdminPermissionAssignment,
	createAssertPermission,
	createGetActorPermissions,
	createGetAuditLog,
	createGrantPermissionToUser,
	createRevokePermissionFromUser,
	createUpdateUserPermissions,
	isSameScope,
	PERMISSION_KEYS,
	type PermissionKey,
} from "@/modules/admin";
import { createAcquireAdminOverride } from "@/modules/admin/application/use-cases/acquire-admin-override";
import { createCheckAdminOverrideActive } from "@/modules/admin/application/use-cases/check-admin-override-active";
import { createGetAdminChatMessages } from "@/modules/admin/application/use-cases/get-admin-chat-messages";
import { createGetAdminOverrideStatus } from "@/modules/admin/application/use-cases/get-admin-override-status";
import { createGetChatOwner } from "@/modules/admin/application/use-cases/get-chat-owner";
import { createGetUserChatMessages } from "@/modules/admin/application/use-cases/get-user-chat-messages";
import { createGetUserChats } from "@/modules/admin/application/use-cases/get-user-chats";
import { createListUsersWithMessages } from "@/modules/admin/application/use-cases/list-users-with-messages";
import { createNotifyAdminOverrideOutcome } from "@/modules/admin/application/use-cases/notify-admin-override-outcome";
import { createReleaseAdminOverride } from "@/modules/admin/application/use-cases/release-admin-override";
import type { Chat } from "@/modules/chats/domain/chat";
import { normalizedEmailSchema } from "@/modules/kernel";
import { asUserId, type UserId } from "@/modules/kernel/domain";
import { ValidationError } from "@/modules/kernel/domain/errors";
import { asChatId, type ChatId } from "@/modules/kernel/domain/ids";
import { toE164PhoneNumber } from "@/modules/kernel/domain/phone";
import type { Message } from "@/modules/messages/domain/message";
import {
	type ExternalRef,
	externalServiceIdSchema,
	type User,
} from "@/modules/users";
import { createInMemoryCacheGateway } from "@/tests/mocks/cache/in-memory-cache-gateway";

const buildAssignment = (
	overrides: Partial<AdminPermissionAssignment>,
): AdminPermissionAssignment => ({
	id: overrides.id ?? "perm-1",
	userId: overrides.userId ?? asUserId("user-1"),
	permissionKey: overrides.permissionKey ?? PERMISSION_KEYS.USERS_READ,
	scope: overrides.scope ?? { scopeType: "global" },
	grantedAt: overrides.grantedAt ?? new Date("2024-01-01T00:00:00.000Z"),
	grantedBy: overrides.grantedBy,
});

const buildInternalUser = (userId: UserId): User => ({
	id: userId,
	name: "Test User",
	email: normalizedEmailSchema.parse("user@example.com"),
	phone: toE164PhoneNumber("+15555550123"),
	kind: "internal",
});

const buildExternalUser = (userId: UserId): User => ({
	id: userId,
	name: "External User",
	email: normalizedEmailSchema.parse("external@example.com"),
	phone: toE164PhoneNumber("+15555550124"),
	kind: "external",
	externalSource: externalServiceIdSchema.parse("partner-service"),
	externalRef: "external-123" as ExternalRef,
	lastExternalVerificationAt: null,
});

const buildGetUserById = (user: User | null) => vi.fn().mockResolvedValue(user);

const buildPermissionRepository = (
	initialAssignments: AdminPermissionAssignment[] = [],
) => {
	const assignments = [...initialAssignments];
	let counter = 1;

	return {
		listActivePermissionsByUser: vi.fn(async (userId) =>
			assignments.filter((permission) => permission.userId === userId),
		),
		grantPermission: vi.fn(async (params) => {
			const existing = assignments.find(
				(permission) =>
					permission.userId === params.userId &&
					permission.permissionKey === params.permissionKey &&
					isSameScope(permission.scope, params.scope),
			);
			if (existing) {
				return { assignment: existing, wasCreated: false };
			}
			const assignment = buildAssignment({
				id: `perm-${counter++}`,
				userId: params.userId,
				permissionKey: params.permissionKey,
				scope: params.scope,
				grantedBy: params.grantedBy,
				grantedAt: new Date("2024-01-02T00:00:00.000Z"),
			});
			assignments.push(assignment);
			return { assignment, wasCreated: true };
		}),
		revokePermission: vi.fn(async (params) => {
			const index = assignments.findIndex(
				(permission) =>
					permission.userId === params.userId &&
					permission.permissionKey === params.permissionKey &&
					isSameScope(permission.scope, params.scope),
			);
			if (index === -1) {
				return false;
			}
			assignments.splice(index, 1);
			return true;
		}),
		revokeIfNotLastHolder: vi.fn(async (params) => {
			const index = assignments.findIndex(
				(permission) =>
					permission.userId === params.userId &&
					permission.permissionKey === params.permissionKey &&
					isSameScope(permission.scope, params.scope),
			);
			if (index === -1) {
				return { outcome: "not_found" as const };
			}
			const holderCount = assignments.filter(
				(permission) =>
					permission.permissionKey === params.permissionKey &&
					isSameScope(permission.scope, params.scope),
			).length;
			if (holderCount <= 1) {
				return { outcome: "is_last_holder" as const };
			}
			assignments.splice(index, 1);
			return { outcome: "revoked" as const };
		}),
		listUsersWithActivePermissions: vi.fn(async () => [
			{
				userId: asUserId("user-1"),
				email: normalizedEmailSchema.parse("user@example.com"),
				phone: toE164PhoneNumber("+15555550123"),
				permissions: assignments,
			},
		]),
		countActiveHolders: vi.fn(
			async (permissionKey: PermissionKey, scope) =>
				assignments.filter(
					(permission) =>
						permission.permissionKey === permissionKey &&
						isSameScope(permission.scope, scope),
				).length,
		),
		withTransaction: vi.fn(async (fn) => {
			const repo = buildPermissionRepository(assignments);
			return fn(repo);
		}),
	};
};

const buildChat = (overrides: Partial<Chat> = {}): Chat => ({
	id: asChatId("chat-1"),
	createdAt: new Date("2024-01-01T00:00:00.000Z"),
	title: "Test chat",
	userId: asUserId("user-1"),
	lastContext: null,
	messageSid: null,
	...overrides,
});

const buildMessage = (overrides: Partial<Message> = {}): Message => ({
	id: "message-1",
	chatId: asChatId("chat-1"),
	role: "user",
	parts: [],
	attachments: [],
	metadata: null,
	createdAt: new Date("2024-01-01T00:00:00.000Z"),
	...overrides,
});

describe("admin permission use cases", () => {
	it("caches and expands actor permissions", async () => {
		const userId = asUserId("user-1");
		const repository = buildPermissionRepository([
			buildAssignment({
				userId,
				permissionKey: PERMISSION_KEYS.USERS_WRITE,
			}),
		]);
		const cacheGateway = createInMemoryCacheGateway();
		const getActorPermissions = createGetActorPermissions({
			permissionRepository: repository,
			cacheGateway,
		});

		const first = await getActorPermissions({ userId });
		const second = await getActorPermissions({ userId });

		expect(first).toEqual(
			expect.arrayContaining([
				{
					permissionKey: PERMISSION_KEYS.USERS_WRITE,
					scope: { scopeType: "global" },
				},
				{
					permissionKey: PERMISSION_KEYS.USERS_READ,
					scope: { scopeType: "global" },
				},
			]),
		);
		expect(second).toEqual(first);
		expect(repository.listActivePermissionsByUser).toHaveBeenCalledTimes(1);
	});

	it("denies when actor lacks permission", async () => {
		const assertPermission = createAssertPermission({
			getActorPermissions: vi.fn().mockResolvedValue([]),
		});

		await expect(
			assertPermission({
				actorUserId: asUserId("user-1"),
				permissionKey: PERMISSION_KEYS.ACCESS_READ,
			}),
		).rejects.toMatchObject({ name: "PermissionDeniedError" });
	});

	it("allows when actor has the required permission", async () => {
		const assertPermission = createAssertPermission({
			getActorPermissions: vi.fn().mockResolvedValue([
				{
					permissionKey: PERMISSION_KEYS.ACCESS_READ,
					scope: { scopeType: "global" },
				},
			]),
		});

		await expect(
			assertPermission({
				actorUserId: asUserId("user-1"),
				permissionKey: PERMISSION_KEYS.ACCESS_READ,
			}),
		).resolves.toBeUndefined();
	});

	it("allows when actor has an implied permission (expanded)", async () => {
		// getActorPermissions returns already-expanded permissions
		// USERS_WRITE implies USERS_READ, so both should be in the list
		const assertPermission = createAssertPermission({
			getActorPermissions: vi.fn().mockResolvedValue([
				{
					permissionKey: PERMISSION_KEYS.USERS_WRITE,
					scope: { scopeType: "global" },
				},
				{
					permissionKey: PERMISSION_KEYS.USERS_READ,
					scope: { scopeType: "global" },
				},
			]),
		});

		await expect(
			assertPermission({
				actorUserId: asUserId("user-1"),
				permissionKey: PERMISSION_KEYS.USERS_READ,
			}),
		).resolves.toBeUndefined();
	});

	it("denies when scope does not match", async () => {
		const assertPermission = createAssertPermission({
			getActorPermissions: vi.fn().mockResolvedValue([
				{
					permissionKey: PERMISSION_KEYS.MESSAGES_READ,
					scope: { scopeType: "user", userId: asUserId("user-2") },
				},
			]),
		});

		await expect(
			assertPermission({
				actorUserId: asUserId("user-1"),
				permissionKey: PERMISSION_KEYS.MESSAGES_READ,
				scope: { scopeType: "global" },
			}),
		).rejects.toMatchObject({ name: "PermissionDeniedError" });
	});

	it("grants permissions and invalidates cache", async () => {
		const repository = buildPermissionRepository();
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const getUserById = vi
			.fn()
			.mockResolvedValue(buildInternalUser(asUserId("user-2")));
		const grantPermission = createGrantPermissionToUser({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
			getUserById,
		});
		const targetUserId = asUserId("user-2");

		const result = await grantPermission({
			actorUserId: asUserId("user-1"),
			targetUserId,
			permissionKey: PERMISSION_KEYS.USERS_READ,
		});

		expect(result.wasCreated).toBe(true);
		expect(repository.grantPermission).toHaveBeenCalled();
		expect(cacheManager.invalidateUserPermissions).toHaveBeenCalledWith(
			targetUserId,
		);
	});

	it("returns existing permission without invalidating cache", async () => {
		const targetUserId = asUserId("user-2");
		const repository = buildPermissionRepository([
			buildAssignment({
				userId: targetUserId,
				permissionKey: PERMISSION_KEYS.USERS_READ,
			}),
		]);
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const getUserById = vi
			.fn()
			.mockResolvedValue(buildInternalUser(targetUserId));
		const grantPermission = createGrantPermissionToUser({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
			getUserById,
		});

		const result = await grantPermission({
			actorUserId: asUserId("user-1"),
			targetUserId,
			permissionKey: PERMISSION_KEYS.USERS_READ,
		});

		expect(result.wasCreated).toBe(false);
		expect(repository.grantPermission).toHaveBeenCalled();
		expect(cacheManager.invalidateUserPermissions).not.toHaveBeenCalled();
	});

	it("blocks granting permissions to external users", async () => {
		const targetUserId = asUserId("user-external");
		const repository = buildPermissionRepository();
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const getUserById = vi
			.fn()
			.mockResolvedValue(buildExternalUser(targetUserId));
		const grantPermission = createGrantPermissionToUser({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
			getUserById,
		});

		await expect(
			grantPermission({
				actorUserId: asUserId("user-1"),
				targetUserId,
				permissionKey: PERMISSION_KEYS.USERS_READ,
			}),
		).rejects.toMatchObject({
			code: "admin.permissions.external_user_forbidden",
			category: "forbidden",
		});

		expect(repository.grantPermission).not.toHaveBeenCalled();
	});

	it("blocks granting permissions to non-existent users", async () => {
		const targetUserId = asUserId("user-nonexistent");
		const repository = buildPermissionRepository();
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const getUserById = vi.fn().mockResolvedValue(null);
		const grantPermission = createGrantPermissionToUser({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
			getUserById,
		});

		await expect(
			grantPermission({
				actorUserId: asUserId("user-1"),
				targetUserId,
				permissionKey: PERMISSION_KEYS.USERS_READ,
			}),
		).rejects.toMatchObject({
			code: "admin.permissions.external_user_forbidden",
			category: "forbidden",
		});

		expect(repository.grantPermission).not.toHaveBeenCalled();
		expect(getUserById).toHaveBeenCalledWith({ id: targetUserId });
	});

	it("prevents revoking the last access manager permission", async () => {
		const targetUserId = asUserId("user-2");
		const repository = buildPermissionRepository([
			buildAssignment({
				userId: targetUserId,
				permissionKey: PERMISSION_KEYS.ACCESS_WRITE,
			}),
		]);
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const revokePermission = createRevokePermissionFromUser({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
		});

		await expect(
			revokePermission({
				actorUserId: asUserId("user-1"),
				targetUserId,
				permissionKey: PERMISSION_KEYS.ACCESS_WRITE,
			}),
		).rejects.toMatchObject({
			name: "CannotRevokeLastAccessManagerError",
		});
	});

	it("returns false when revoking a missing permission", async () => {
		const repository = buildPermissionRepository();
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const revokePermission = createRevokePermissionFromUser({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
		});

		const result = await revokePermission({
			actorUserId: asUserId("user-1"),
			targetUserId: asUserId("user-2"),
			permissionKey: PERMISSION_KEYS.USERS_READ,
		});

		expect(result.revoked).toBe(false);
	});

	it("successfully revokes a non-critical permission and invalidates cache", async () => {
		const targetUserId = asUserId("user-2");
		const repository = buildPermissionRepository([
			buildAssignment({
				userId: targetUserId,
				permissionKey: PERMISSION_KEYS.USERS_READ,
			}),
		]);
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const revokePermission = createRevokePermissionFromUser({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
		});

		const result = await revokePermission({
			actorUserId: asUserId("user-1"),
			targetUserId,
			permissionKey: PERMISSION_KEYS.USERS_READ,
		});

		expect(result.revoked).toBe(true);
		expect(cacheManager.invalidateUserPermissions).toHaveBeenCalledWith(
			targetUserId,
		);
	});

	it("successfully revokes critical permission when multiple holders exist", async () => {
		const targetUserId = asUserId("user-2");
		const repository = buildPermissionRepository([
			buildAssignment({
				userId: asUserId("user-1"),
				permissionKey: PERMISSION_KEYS.ACCESS_WRITE,
			}),
			buildAssignment({
				userId: targetUserId,
				permissionKey: PERMISSION_KEYS.ACCESS_WRITE,
			}),
		]);
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const revokePermission = createRevokePermissionFromUser({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
		});

		const result = await revokePermission({
			actorUserId: asUserId("user-1"),
			targetUserId,
			permissionKey: PERMISSION_KEYS.ACCESS_WRITE,
		});

		expect(result.revoked).toBe(true);
		expect(cacheManager.invalidateUserPermissions).toHaveBeenCalledWith(
			targetUserId,
		);
	});

	it("returns false when critical permission not found", async () => {
		const repository = buildPermissionRepository();
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const revokePermission = createRevokePermissionFromUser({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
		});

		const result = await revokePermission({
			actorUserId: asUserId("user-1"),
			targetUserId: asUserId("user-2"),
			permissionKey: PERMISSION_KEYS.ACCESS_READ,
		});

		expect(result.revoked).toBe(false);
	});
});

describe("updateUserPermissions use case", () => {
	it("grants multiple permissions atomically", async () => {
		const repository = buildPermissionRepository();
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const updateUserPermissions = createUpdateUserPermissions({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
			getUserById: buildGetUserById(buildInternalUser(asUserId("user-2"))),
		});
		const targetUserId = asUserId("user-2");

		const result = await updateUserPermissions({
			actorUserId: asUserId("user-1"),
			targetUserId,
			toGrant: [PERMISSION_KEYS.USERS_READ, PERMISSION_KEYS.MESSAGES_READ],
			toRevoke: [],
		});

		expect(result.granted).toEqual(
			expect.arrayContaining([
				PERMISSION_KEYS.USERS_READ,
				PERMISSION_KEYS.MESSAGES_READ,
			]),
		);
		expect(result.revoked).toEqual([]);
		expect(cacheManager.invalidateUserPermissions).toHaveBeenCalledWith(
			targetUserId,
		);
	});

	it("blocks permission grants for external users", async () => {
		const targetUserId = asUserId("user-external");
		const repository = buildPermissionRepository();
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const updateUserPermissions = createUpdateUserPermissions({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
			getUserById: buildGetUserById(buildExternalUser(targetUserId)),
		});

		await expect(
			updateUserPermissions({
				actorUserId: asUserId("user-1"),
				targetUserId,
				toGrant: [PERMISSION_KEYS.USERS_READ],
				toRevoke: [],
			}),
		).rejects.toMatchObject({
			code: "admin.permissions.external_user_forbidden",
			category: "forbidden",
		});

		expect(repository.grantPermission).not.toHaveBeenCalled();
	});

	it("revokes multiple permissions atomically", async () => {
		const targetUserId = asUserId("user-2");
		const repository = buildPermissionRepository([
			buildAssignment({
				userId: targetUserId,
				permissionKey: PERMISSION_KEYS.USERS_READ,
			}),
			buildAssignment({
				userId: targetUserId,
				permissionKey: PERMISSION_KEYS.MESSAGES_READ,
			}),
		]);
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const updateUserPermissions = createUpdateUserPermissions({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
			getUserById: buildGetUserById(buildInternalUser(targetUserId)),
		});

		const result = await updateUserPermissions({
			actorUserId: asUserId("user-1"),
			targetUserId,
			toGrant: [],
			toRevoke: [PERMISSION_KEYS.USERS_READ, PERMISSION_KEYS.MESSAGES_READ],
		});

		expect(result.granted).toEqual([]);
		expect(result.revoked).toEqual(
			expect.arrayContaining([
				PERMISSION_KEYS.USERS_READ,
				PERMISSION_KEYS.MESSAGES_READ,
			]),
		);
		expect(cacheManager.invalidateUserPermissions).toHaveBeenCalledWith(
			targetUserId,
		);
	});

	it("handles mixed grants and revokes", async () => {
		const targetUserId = asUserId("user-2");
		const repository = buildPermissionRepository([
			buildAssignment({
				userId: targetUserId,
				permissionKey: PERMISSION_KEYS.USERS_READ,
			}),
		]);
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const updateUserPermissions = createUpdateUserPermissions({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
			getUserById: buildGetUserById(buildInternalUser(targetUserId)),
		});

		const result = await updateUserPermissions({
			actorUserId: asUserId("user-1"),
			targetUserId,
			toGrant: [PERMISSION_KEYS.MESSAGES_READ],
			toRevoke: [PERMISSION_KEYS.USERS_READ],
		});

		expect(result.granted).toContain(PERMISSION_KEYS.MESSAGES_READ);
		expect(result.revoked).toContain(PERMISSION_KEYS.USERS_READ);
		expect(cacheManager.invalidateUserPermissions).toHaveBeenCalledWith(
			targetUserId,
		);
	});

	it("throws on critical permission last-holder revocation", async () => {
		const targetUserId = asUserId("user-2");
		const repository = buildPermissionRepository([
			buildAssignment({
				userId: targetUserId,
				permissionKey: PERMISSION_KEYS.ACCESS_WRITE,
			}),
		]);
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const updateUserPermissions = createUpdateUserPermissions({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
			getUserById: buildGetUserById(buildInternalUser(targetUserId)),
		});

		await expect(
			updateUserPermissions({
				actorUserId: asUserId("user-1"),
				targetUserId,
				toGrant: [],
				toRevoke: [PERMISSION_KEYS.ACCESS_WRITE],
			}),
		).rejects.toMatchObject({
			name: "CannotRevokeLastAccessManagerError",
		});
		expect(cacheManager.invalidateUserPermissions).not.toHaveBeenCalled();
	});

	it("revokes critical permission when multiple holders exist", async () => {
		const targetUserId = asUserId("user-2");
		const repository = buildPermissionRepository([
			buildAssignment({
				userId: asUserId("user-1"),
				permissionKey: PERMISSION_KEYS.ACCESS_WRITE,
			}),
			buildAssignment({
				userId: targetUserId,
				permissionKey: PERMISSION_KEYS.ACCESS_WRITE,
			}),
		]);
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const updateUserPermissions = createUpdateUserPermissions({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
			getUserById: buildGetUserById(buildInternalUser(targetUserId)),
		});

		const result = await updateUserPermissions({
			actorUserId: asUserId("user-1"),
			targetUserId,
			toGrant: [],
			toRevoke: [PERMISSION_KEYS.ACCESS_WRITE],
		});

		expect(result.revoked).toContain(PERMISSION_KEYS.ACCESS_WRITE);
		expect(cacheManager.invalidateUserPermissions).toHaveBeenCalledWith(
			targetUserId,
		);
	});

	it("requires ACCESS_WRITE permission", async () => {
		const repository = buildPermissionRepository();
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockRejectedValue(
			Object.assign(new Error("Permission denied"), {
				name: "PermissionDeniedError",
			}),
		);
		const updateUserPermissions = createUpdateUserPermissions({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
			getUserById: buildGetUserById(buildInternalUser(asUserId("user-2"))),
		});

		await expect(
			updateUserPermissions({
				actorUserId: asUserId("user-1"),
				targetUserId: asUserId("user-2"),
				toGrant: [PERMISSION_KEYS.USERS_READ],
				toRevoke: [],
			}),
		).rejects.toMatchObject({ name: "PermissionDeniedError" });
	});

	it("returns empty results when no changes requested", async () => {
		const repository = buildPermissionRepository();
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const updateUserPermissions = createUpdateUserPermissions({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
			getUserById: buildGetUserById(buildInternalUser(asUserId("user-2"))),
		});

		const result = await updateUserPermissions({
			actorUserId: asUserId("user-1"),
			targetUserId: asUserId("user-2"),
			toGrant: [],
			toRevoke: [],
		});

		expect(result).toEqual({ granted: [], revoked: [] });
		expect(cacheManager.invalidateUserPermissions).not.toHaveBeenCalled();
	});

	it("does not invalidate cache when no actual changes occur", async () => {
		const targetUserId = asUserId("user-2");
		const repository = buildPermissionRepository([
			buildAssignment({
				userId: targetUserId,
				permissionKey: PERMISSION_KEYS.USERS_READ,
			}),
		]);
		const cacheManager = {
			invalidateUserPermissions: vi.fn().mockResolvedValue(undefined),
			setUserPermissions: vi.fn().mockResolvedValue(undefined),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const updateUserPermissions = createUpdateUserPermissions({
			permissionRepository: repository,
			cacheManager,
			assertPermission,
			getUserById: buildGetUserById(buildInternalUser(targetUserId)),
		});

		const result = await updateUserPermissions({
			actorUserId: asUserId("user-1"),
			targetUserId,
			toGrant: [PERMISSION_KEYS.USERS_READ],
			toRevoke: [PERMISSION_KEYS.MESSAGES_READ],
		});

		expect(result.granted).toEqual([]);
		expect(result.revoked).toEqual([]);
		expect(cacheManager.invalidateUserPermissions).not.toHaveBeenCalled();
	});
});

describe("getAuditLog use case", () => {
	const buildAuditRepository = () => ({
		getAuditLog: vi.fn().mockResolvedValue({
			entries: [
				{
					id: "entry-1",
					action: "grant",
					targetUserId: asUserId("user-1"),
					targetUserEmail: "user@example.com",
					permissionKey: PERMISSION_KEYS.USERS_READ,
					scopeType: "global",
					timestamp: new Date("2024-01-01T00:00:00.000Z"),
				},
			],
			total: 1,
		}),
	});

	it("validates page must be >= 1", async () => {
		const getAuditLog = createGetAuditLog({
			auditRepository: buildAuditRepository(),
			assertPermission: vi.fn().mockResolvedValue(undefined),
		});

		await expect(
			getAuditLog({
				actorUserId: asUserId("admin-1"),
				page: 0,
				limit: 10,
			}),
		).rejects.toThrow(ValidationError);
	});

	it("validates page must be an integer", async () => {
		const getAuditLog = createGetAuditLog({
			auditRepository: buildAuditRepository(),
			assertPermission: vi.fn().mockResolvedValue(undefined),
		});

		await expect(
			getAuditLog({
				actorUserId: asUserId("admin-1"),
				page: 1.5,
				limit: 10,
			}),
		).rejects.toThrow(ValidationError);
	});

	it("validates limit must be >= 1", async () => {
		const getAuditLog = createGetAuditLog({
			auditRepository: buildAuditRepository(),
			assertPermission: vi.fn().mockResolvedValue(undefined),
		});

		await expect(
			getAuditLog({
				actorUserId: asUserId("admin-1"),
				page: 1,
				limit: 0,
			}),
		).rejects.toThrow(ValidationError);
	});

	it("validates limit must be <= 100", async () => {
		const getAuditLog = createGetAuditLog({
			auditRepository: buildAuditRepository(),
			assertPermission: vi.fn().mockResolvedValue(undefined),
		});

		await expect(
			getAuditLog({
				actorUserId: asUserId("admin-1"),
				page: 1,
				limit: 101,
			}),
		).rejects.toThrow(ValidationError);
	});

	it("validates limit must be an integer", async () => {
		const getAuditLog = createGetAuditLog({
			auditRepository: buildAuditRepository(),
			assertPermission: vi.fn().mockResolvedValue(undefined),
		});

		await expect(
			getAuditLog({
				actorUserId: asUserId("admin-1"),
				page: 1,
				limit: 10.5,
			}),
		).rejects.toThrow(ValidationError);
	});

	it("asserts AUDIT_READ permission", async () => {
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const getAuditLog = createGetAuditLog({
			auditRepository: buildAuditRepository(),
			assertPermission,
		});

		await getAuditLog({
			actorUserId: asUserId("admin-1"),
			page: 1,
			limit: 10,
		});

		expect(assertPermission).toHaveBeenCalledWith({
			actorUserId: asUserId("admin-1"),
			permissionKey: PERMISSION_KEYS.AUDIT_READ,
			scope: { scopeType: "global" },
		});
	});

	it("returns audit log entries from repository", async () => {
		const auditRepository = buildAuditRepository();
		const getAuditLog = createGetAuditLog({
			auditRepository,
			assertPermission: vi.fn().mockResolvedValue(undefined),
		});

		const result = await getAuditLog({
			actorUserId: asUserId("admin-1"),
			page: 1,
			limit: 10,
		});

		expect(result.entries).toHaveLength(1);
		expect(result.total).toBe(1);
		expect(auditRepository.getAuditLog).toHaveBeenCalledWith({
			page: 1,
			limit: 10,
		});
	});

	it("passes filters to repository", async () => {
		const auditRepository = buildAuditRepository();
		const getAuditLog = createGetAuditLog({
			auditRepository,
			assertPermission: vi.fn().mockResolvedValue(undefined),
		});

		await getAuditLog({
			actorUserId: asUserId("admin-1"),
			page: 1,
			limit: 10,
			filters: {
				action: "grant",
				userId: "user-1",
				permissionKey: "admin:users:read",
			},
		});

		expect(auditRepository.getAuditLog).toHaveBeenCalledWith({
			page: 1,
			limit: 10,
			action: "grant",
			userId: "user-1",
			permissionKey: "admin:users:read",
		});
	});

	it("denies access when actor lacks AUDIT_READ permission", async () => {
		const getAuditLog = createGetAuditLog({
			auditRepository: buildAuditRepository(),
			assertPermission: vi.fn().mockRejectedValue(
				Object.assign(new Error("Permission denied"), {
					name: "PermissionDeniedError",
				}),
			),
		});

		await expect(
			getAuditLog({
				actorUserId: asUserId("admin-1"),
				page: 1,
				limit: 10,
			}),
		).rejects.toMatchObject({ name: "PermissionDeniedError" });
	});
});

describe("admin override use cases", () => {
	const buildAdminId = (value: string) => asUserId(value);
	const buildAdminEmail = (value: string) => normalizedEmailSchema.parse(value);
	const buildChatId = (value: string) => asChatId(value);

	const createMockClock = (
		now: Date = new Date("2024-01-01T00:00:00.000Z"),
	) => ({
		now: () => now,
	});

	describe("checkAdminOverrideActive", () => {
		it("returns isActive: false when no override exists", async () => {
			const cacheGateway = createInMemoryCacheGateway();
			const checkActive = createCheckAdminOverrideActive({ cacheGateway });

			const result = await checkActive({ chatId: buildChatId("chat-1") });

			expect(result.isActive).toBe(false);
		});

		it("returns isActive: true when override exists", async () => {
			const cacheGateway = createInMemoryCacheGateway();
			const clock = createMockClock();
			const acquireOverride = createAcquireAdminOverride({
				cacheGateway,
				clock,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});
			const checkActive = createCheckAdminOverrideActive({ cacheGateway });

			await acquireOverride({
				adminId: buildAdminId("admin-1"),
				adminEmail: buildAdminEmail("admin@example.com"),
				chatId: buildChatId("chat-1"),
			});

			const result = await checkActive({ chatId: buildChatId("chat-1") });

			expect(result.isActive).toBe(true);
		});
	});

	describe("getAdminOverrideStatus", () => {
		it("returns null when no override exists", async () => {
			const cacheGateway = createInMemoryCacheGateway();
			const getStatus = createGetAdminOverrideStatus({
				cacheGateway,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});

			const result = await getStatus({
				actorUserId: buildAdminId("admin-1"),
				chatId: buildChatId("chat-1"),
			});

			expect(result).toBeNull();
		});

		it("returns override state when override exists", async () => {
			const cacheGateway = createInMemoryCacheGateway();
			const clock = createMockClock();
			const acquireOverride = createAcquireAdminOverride({
				cacheGateway,
				clock,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});
			const getStatus = createGetAdminOverrideStatus({
				cacheGateway,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});

			await acquireOverride({
				adminId: buildAdminId("admin-1"),
				adminEmail: buildAdminEmail("admin@example.com"),
				chatId: buildChatId("chat-1"),
			});

			const result = await getStatus({
				actorUserId: buildAdminId("admin-1"),
				chatId: buildChatId("chat-1"),
			});

			expect(result).toEqual({
				adminId: buildAdminId("admin-1"),
				adminEmail: buildAdminEmail("admin@example.com"),
				chatId: buildChatId("chat-1"),
				activatedAt: clock.now().getTime(),
			});
		});
	});

	describe("acquireAdminOverride", () => {
		it("acquires override when none exists", async () => {
			const cacheGateway = createInMemoryCacheGateway();
			const clock = createMockClock();
			const acquireOverride = createAcquireAdminOverride({
				cacheGateway,
				clock,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});

			const result = await acquireOverride({
				adminId: buildAdminId("admin-1"),
				adminEmail: buildAdminEmail("admin@example.com"),
				chatId: buildChatId("chat-1"),
			});

			expect(result).toEqual({ acquired: true });
		});

		it("extends override when same admin requests again", async () => {
			const cacheGateway = createInMemoryCacheGateway();
			const clock = createMockClock();
			const acquireOverride = createAcquireAdminOverride({
				cacheGateway,
				clock,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});

			await acquireOverride({
				adminId: buildAdminId("admin-1"),
				adminEmail: buildAdminEmail("admin@example.com"),
				chatId: buildChatId("chat-1"),
			});

			const result = await acquireOverride({
				adminId: buildAdminId("admin-1"),
				adminEmail: buildAdminEmail("admin@example.com"),
				chatId: buildChatId("chat-1"),
			});

			expect(result).toEqual({ acquired: true });
		});

		it("fails when different admin holds override", async () => {
			const cacheGateway = createInMemoryCacheGateway();
			const clock = createMockClock();
			const acquireOverride = createAcquireAdminOverride({
				cacheGateway,
				clock,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});

			await acquireOverride({
				adminId: buildAdminId("admin-1"),
				adminEmail: buildAdminEmail("admin1@example.com"),
				chatId: buildChatId("chat-1"),
			});

			const result = await acquireOverride({
				adminId: buildAdminId("admin-2"),
				adminEmail: buildAdminEmail("admin2@example.com"),
				chatId: buildChatId("chat-1"),
			});

			expect(result).toEqual({
				acquired: false,
				heldBy: {
					adminId: buildAdminId("admin-1"),
					adminEmail: buildAdminEmail("admin1@example.com"),
				},
			});
		});

		it("allows different chats to have different overrides", async () => {
			const cacheGateway = createInMemoryCacheGateway();
			const clock = createMockClock();
			const acquireOverride = createAcquireAdminOverride({
				cacheGateway,
				clock,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});

			const result1 = await acquireOverride({
				adminId: buildAdminId("admin-1"),
				adminEmail: buildAdminEmail("admin1@example.com"),
				chatId: buildChatId("chat-1"),
			});

			const result2 = await acquireOverride({
				adminId: buildAdminId("admin-2"),
				adminEmail: buildAdminEmail("admin2@example.com"),
				chatId: buildChatId("chat-2"),
			});

			expect(result1).toEqual({ acquired: true });
			expect(result2).toEqual({ acquired: true });
		});
	});

	describe("releaseAdminOverride", () => {
		it("returns released: true when no override exists", async () => {
			const cacheGateway = createInMemoryCacheGateway();
			const releaseOverride = createReleaseAdminOverride({
				cacheGateway,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});

			const result = await releaseOverride({
				adminId: buildAdminId("admin-1"),
				chatId: buildChatId("chat-1"),
			});

			expect(result).toEqual({ released: true });
		});

		it("releases override when same admin releases", async () => {
			const cacheGateway = createInMemoryCacheGateway();
			const clock = createMockClock();
			const acquireOverride = createAcquireAdminOverride({
				cacheGateway,
				clock,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});
			const releaseOverride = createReleaseAdminOverride({
				cacheGateway,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});

			await acquireOverride({
				adminId: buildAdminId("admin-1"),
				adminEmail: buildAdminEmail("admin@example.com"),
				chatId: buildChatId("chat-1"),
			});

			const result = await releaseOverride({
				adminId: buildAdminId("admin-1"),
				chatId: buildChatId("chat-1"),
			});

			expect(result).toEqual({ released: true });
		});

		it("verifies override is actually released", async () => {
			const cacheGateway = createInMemoryCacheGateway();
			const clock = createMockClock();
			const acquireOverride = createAcquireAdminOverride({
				cacheGateway,
				clock,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});
			const releaseOverride = createReleaseAdminOverride({
				cacheGateway,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});
			const checkActive = createCheckAdminOverrideActive({ cacheGateway });

			await acquireOverride({
				adminId: buildAdminId("admin-1"),
				adminEmail: buildAdminEmail("admin@example.com"),
				chatId: buildChatId("chat-1"),
			});

			await releaseOverride({
				adminId: buildAdminId("admin-1"),
				chatId: buildChatId("chat-1"),
			});

			const status = await checkActive({ chatId: buildChatId("chat-1") });
			expect(status.isActive).toBe(false);
		});

		it("fails when different admin tries to release", async () => {
			const cacheGateway = createInMemoryCacheGateway();
			const clock = createMockClock();
			const acquireOverride = createAcquireAdminOverride({
				cacheGateway,
				clock,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});
			const releaseOverride = createReleaseAdminOverride({
				cacheGateway,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});

			await acquireOverride({
				adminId: buildAdminId("admin-1"),
				adminEmail: buildAdminEmail("admin@example.com"),
				chatId: buildChatId("chat-1"),
			});

			const result = await releaseOverride({
				adminId: buildAdminId("admin-2"),
				chatId: buildChatId("chat-1"),
			});

			expect(result).toEqual({ released: false });
		});

		it("denies access when actor lacks MESSAGES_WRITE permission", async () => {
			const cacheGateway = createInMemoryCacheGateway();
			const releaseOverride = createReleaseAdminOverride({
				cacheGateway,
				assertPermission: vi.fn().mockRejectedValue(
					Object.assign(new Error("Permission denied"), {
						name: "PermissionDeniedError",
					}),
				),
			});

			await expect(
				releaseOverride({
					adminId: buildAdminId("admin-1"),
					chatId: buildChatId("chat-1"),
				}),
			).rejects.toMatchObject({ name: "PermissionDeniedError" });
		});

		it("does not release override held by different admin", async () => {
			const cacheGateway = createInMemoryCacheGateway();
			const clock = createMockClock();
			const acquireOverride = createAcquireAdminOverride({
				cacheGateway,
				clock,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});
			const releaseOverride = createReleaseAdminOverride({
				cacheGateway,
				assertPermission: vi.fn().mockResolvedValue(undefined),
			});
			const checkActive = createCheckAdminOverrideActive({ cacheGateway });

			await acquireOverride({
				adminId: buildAdminId("admin-1"),
				adminEmail: buildAdminEmail("admin@example.com"),
				chatId: buildChatId("chat-1"),
			});

			await releaseOverride({
				adminId: buildAdminId("admin-2"),
				chatId: buildChatId("chat-1"),
			});

			const status = await checkActive({ chatId: buildChatId("chat-1") });
			expect(status.isActive).toBe(true);
		});
	});
});

describe("getUserChatMessages use case", () => {
	it("short-circuits when chat is missing", async () => {
		const messagesRepository = {
			getUserChatMessages: vi.fn(async () => ({ outcome: "chat_not_found" })),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const getUserChatMessages = createGetUserChatMessages({
			messagesRepository,
			assertPermission,
		});

		await expect(
			getUserChatMessages({
				actorUserId: asUserId("admin-1"),
				targetUserId: asUserId("user-1"),
				chatId: asChatId("chat-1"),
			}),
		).rejects.toMatchObject({ code: "not_found:chat" });
	});

	it("short-circuits when chat does not belong to target user", async () => {
		const messagesRepository = {
			getUserChatMessages: vi.fn(async () => ({ outcome: "forbidden" })),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const getUserChatMessages = createGetUserChatMessages({
			messagesRepository,
			assertPermission,
		});

		await expect(
			getUserChatMessages({
				actorUserId: asUserId("admin-1"),
				targetUserId: asUserId("user-1"),
				chatId: asChatId("chat-1"),
			}),
		).rejects.toMatchObject({ code: "forbidden:chat" });
	});

	it("returns user and messages after verifying chat ownership", async () => {
		const chat = buildChat();
		const user = {
			id: asUserId("user-1"),
			email: normalizedEmailSchema.parse("user@example.com"),
			phone: toE164PhoneNumber("+15555550000"),
		};
		const messages = [buildMessage({ id: "message-1" })];
		const messagesRepository = {
			getUserChatMessages: vi.fn(async () => ({
				outcome: "ok",
				chat,
				messages,
				user,
			})),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const getUserChatMessages = createGetUserChatMessages({
			messagesRepository,
			assertPermission,
		});

		const result = await getUserChatMessages({
			actorUserId: asUserId("admin-1"),
			targetUserId: asUserId("user-1"),
			chatId: asChatId("chat-1"),
		});

		expect(result.chat).toEqual(chat);
		expect(result.messages).toEqual(messages);
		expect(result.user).toEqual({ email: user.email, phone: user.phone });
		expect(messagesRepository.getUserChatMessages).toHaveBeenCalledWith({
			chatId: asChatId("chat-1"),
			targetUserId: asUserId("user-1"),
		});
	});
});

describe("getChatOwner use case", () => {
	interface ChatOwnerTestData {
		userId: string;
		email: string;
		phone: string;
	}
	const buildMessagesRepository = (
		chatOwnerMap: Record<string, ChatOwnerTestData>,
	) => ({
		getChatOwner: vi.fn(async (chatId: ChatId) => {
			const owner = chatOwnerMap[chatId];
			return owner
				? {
						userId: asUserId(owner.userId),
						email: normalizedEmailSchema.parse(owner.email),
						phone: toE164PhoneNumber(owner.phone),
					}
				: null;
		}),
		listUsersWithChats: vi.fn(),
		getUserChats: vi.fn(),
		getUserChatMessages: vi.fn(),
		getChatUserWithLatestInboundWaId: vi.fn(),
	});

	it("returns chat owner when actor has MESSAGES_READ permission", async () => {
		const messagesRepository = buildMessagesRepository({
			"chat-1": {
				userId: "user-1",
				email: "user1@example.com",
				phone: "+15555550001",
			},
		});
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const cacheGateway = createInMemoryCacheGateway();
		const getChatOwner = createGetChatOwner({
			messagesRepository,
			cacheGateway,
			assertPermission,
		});

		const result = await getChatOwner({
			actorUserId: asUserId("admin-1"),
			chatId: asChatId("chat-1"),
		});

		expect(result).toEqual({
			userId: asUserId("user-1"),
			email: "user1@example.com",
			phone: "+15555550001",
		});
		expect(messagesRepository.getChatOwner).toHaveBeenCalledWith(
			asChatId("chat-1"),
		);
	});

	it("asserts MESSAGES_READ permission with global scope", async () => {
		const messagesRepository = buildMessagesRepository({
			"chat-1": {
				userId: "user-1",
				email: "user1@example.com",
				phone: "+15555550001",
			},
		});
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const cacheGateway = createInMemoryCacheGateway();
		const getChatOwner = createGetChatOwner({
			messagesRepository,
			cacheGateway,
			assertPermission,
		});

		await getChatOwner({
			actorUserId: asUserId("admin-1"),
			chatId: asChatId("chat-1"),
		});

		expect(assertPermission).toHaveBeenCalledWith({
			actorUserId: asUserId("admin-1"),
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
			scope: { scopeType: "global" },
		});
	});

	it("returns null when chat does not exist", async () => {
		const messagesRepository = buildMessagesRepository({});
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const cacheGateway = createInMemoryCacheGateway();
		const getChatOwner = createGetChatOwner({
			messagesRepository,
			cacheGateway,
			assertPermission,
		});

		const result = await getChatOwner({
			actorUserId: asUserId("admin-1"),
			chatId: asChatId("nonexistent-chat"),
		});

		expect(result).toBeNull();
	});

	it("denies access when actor lacks MESSAGES_READ permission", async () => {
		const messagesRepository = buildMessagesRepository({
			"chat-1": {
				userId: "user-1",
				email: "user1@example.com",
				phone: "+15555550001",
			},
		});
		const cacheGateway = createInMemoryCacheGateway();
		const getChatOwner = createGetChatOwner({
			messagesRepository,
			cacheGateway,
			assertPermission: vi.fn().mockRejectedValue(
				Object.assign(new Error("Permission denied"), {
					name: "PermissionDeniedError",
				}),
			),
		});

		await expect(
			getChatOwner({
				actorUserId: asUserId("admin-1"),
				chatId: asChatId("chat-1"),
			}),
		).rejects.toMatchObject({ name: "PermissionDeniedError" });

		expect(messagesRepository.getChatOwner).not.toHaveBeenCalled();
	});
});

describe("listAccessUsers use case", () => {
	it("asserts permission and returns access users payload", async () => {
		const accessRepository = {
			listAccessUsers: vi.fn(async () => ({
				users: { users: [], total: 0 },
				permissions: [],
			})),
		};
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const { createListAccessUsers } = await import(
			"@/modules/admin/application/use-cases/list-access-users"
		);

		const listAccessUsers = createListAccessUsers({
			accessRepository,
			assertPermission,
		});

		const result = await listAccessUsers({
			actorUserId: asUserId("admin-1"),
			page: 1,
			limit: 10,
		});

		expect(assertPermission).toHaveBeenCalledWith({
			actorUserId: asUserId("admin-1"),
			permissionKey: PERMISSION_KEYS.ACCESS_READ,
			scope: { scopeType: "global" },
		});
		expect(accessRepository.listAccessUsers).toHaveBeenCalledWith({
			page: 1,
			limit: 10,
		});
		expect(result).toEqual({ users: { users: [], total: 0 }, permissions: [] });
	});
});

describe("getUserChats use case", () => {
	const buildMessagesRepository = () => ({
		getUserChats: vi.fn(async () => ({
			chats: [buildChat()],
			total: 1,
		})),
		listUsersWithChats: vi.fn(),
		getUserChatMessages: vi.fn(),
		getChatOwner: vi.fn(),
		getChatUserWithLatestInboundWaId: vi.fn(),
	});

	it("asserts MESSAGES_READ permission with global scope", async () => {
		const messagesRepository = buildMessagesRepository();
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const getUserChats = createGetUserChats({
			messagesRepository,
			assertPermission,
		});

		await getUserChats({
			actorUserId: asUserId("admin-1"),
			targetUserId: asUserId("user-1"),
			page: 1,
			limit: 10,
		});

		expect(assertPermission).toHaveBeenCalledWith({
			actorUserId: asUserId("admin-1"),
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
			scope: { scopeType: "global" },
		});
	});

	it("returns chats from repository", async () => {
		const messagesRepository = buildMessagesRepository();
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const getUserChats = createGetUserChats({
			messagesRepository,
			assertPermission,
		});

		const result = await getUserChats({
			actorUserId: asUserId("admin-1"),
			targetUserId: asUserId("user-1"),
			page: 1,
			limit: 10,
		});

		expect(result.chats).toHaveLength(1);
		expect(result.total).toBe(1);
		expect(messagesRepository.getUserChats).toHaveBeenCalledWith({
			userId: asUserId("user-1"),
			page: 1,
			limit: 10,
		});
	});

	it("denies access when actor lacks permission", async () => {
		const messagesRepository = buildMessagesRepository();
		const getUserChats = createGetUserChats({
			messagesRepository,
			assertPermission: vi.fn().mockRejectedValue(
				Object.assign(new Error("Permission denied"), {
					name: "PermissionDeniedError",
				}),
			),
		});

		await expect(
			getUserChats({
				actorUserId: asUserId("admin-1"),
				targetUserId: asUserId("user-1"),
				page: 1,
				limit: 10,
			}),
		).rejects.toMatchObject({ name: "PermissionDeniedError" });
	});

	it("validates pagination - page must be >= 1", async () => {
		const messagesRepository = buildMessagesRepository();
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const getUserChats = createGetUserChats({
			messagesRepository,
			assertPermission,
		});

		await expect(
			getUserChats({
				actorUserId: asUserId("admin-1"),
				targetUserId: asUserId("user-1"),
				page: 0,
				limit: 10,
			}),
		).rejects.toThrow(ValidationError);
	});
});

describe("listUsersWithMessages use case", () => {
	const buildMessagesRepository = () => ({
		listUsersWithChats: vi.fn(async () => ({
			users: [
				{
					id: asUserId("user-1"),
					email: "user@example.com",
					phone: "+15555550000",
					chatCount: 5,
					messageCount: 100,
					lastMessageAt: new Date("2024-01-15T10:00:00.000Z"),
					lastMessageChatId: asChatId("chat-1"),
				},
			],
			total: 1,
		})),
		getUserChats: vi.fn(),
		getUserChatMessages: vi.fn(),
		getChatOwner: vi.fn(),
		getChatUserWithLatestInboundWaId: vi.fn(),
	});

	it("asserts MESSAGES_READ permission with global scope", async () => {
		const messagesRepository = buildMessagesRepository();
		const cacheGateway = createInMemoryCacheGateway();
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const listUsersWithMessages = createListUsersWithMessages({
			messagesRepository,
			cacheGateway,
			assertPermission,
		});

		await listUsersWithMessages({
			actorUserId: asUserId("admin-1"),
			page: 1,
			limit: 10,
		});

		expect(assertPermission).toHaveBeenCalledWith({
			actorUserId: asUserId("admin-1"),
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
			scope: { scopeType: "global" },
		});
	});

	it("returns users with chat stats from repository", async () => {
		const messagesRepository = buildMessagesRepository();
		const cacheGateway = createInMemoryCacheGateway();
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const listUsersWithMessages = createListUsersWithMessages({
			messagesRepository,
			cacheGateway,
			assertPermission,
		});

		const result = await listUsersWithMessages({
			actorUserId: asUserId("admin-1"),
			page: 1,
			limit: 10,
		});

		expect(result.users).toHaveLength(1);
		expect(result.total).toBe(1);
		expect(result.users[0]).toMatchObject({
			email: "user@example.com",
			chatCount: 5,
		});
	});

	it("denies access when actor lacks permission", async () => {
		const messagesRepository = buildMessagesRepository();
		const cacheGateway = createInMemoryCacheGateway();
		const listUsersWithMessages = createListUsersWithMessages({
			messagesRepository,
			cacheGateway,
			assertPermission: vi.fn().mockRejectedValue(
				Object.assign(new Error("Permission denied"), {
					name: "PermissionDeniedError",
				}),
			),
		});

		await expect(
			listUsersWithMessages({
				actorUserId: asUserId("admin-1"),
				page: 1,
				limit: 10,
			}),
		).rejects.toMatchObject({ name: "PermissionDeniedError" });
	});

	it("validates pagination - limit must be >= 1", async () => {
		const messagesRepository = buildMessagesRepository();
		const cacheGateway = createInMemoryCacheGateway();
		const assertPermission = vi.fn().mockResolvedValue(undefined);
		const listUsersWithMessages = createListUsersWithMessages({
			messagesRepository,
			cacheGateway,
			assertPermission,
		});

		await expect(
			listUsersWithMessages({
				actorUserId: asUserId("admin-1"),
				page: 1,
				limit: 0,
			}),
		).rejects.toThrow(ValidationError);
	});
});

describe("getAdminChatMessages use case", () => {
	const buildChatRepository = (chatExists: boolean) => ({
		getByIdWithMessages: vi.fn(async () =>
			chatExists
				? {
						chat: buildChat(),
						messages: [buildMessage()],
					}
				: null,
		),
		save: vi.fn(),
		deleteById: vi.fn(),
		deleteAllByUserId: vi.fn(),
		getByUserId: vi.fn(),
		getById: vi.fn(),
		getLatestForUser: vi.fn(),
		getLatestChatWithMessages: vi.fn(),
	});

	it("returns messages when chat exists", async () => {
		const chatRepository = buildChatRepository(true);
		const getAdminChatMessages = createGetAdminChatMessages({
			chatRepository,
			assertPermission: vi.fn().mockResolvedValue(undefined),
		});

		const result = await getAdminChatMessages({
			actorUserId: asUserId("admin-1"),
			chatId: asChatId("chat-1"),
		});

		expect(result.messages).toHaveLength(1);
		expect(chatRepository.getByIdWithMessages).toHaveBeenCalledWith({
			chatId: asChatId("chat-1"),
			since: undefined,
		});
	});

	it("returns messages with since filter", async () => {
		const chatRepository = buildChatRepository(true);
		const getAdminChatMessages = createGetAdminChatMessages({
			chatRepository,
			assertPermission: vi.fn().mockResolvedValue(undefined),
		});
		const sinceDate = new Date("2024-01-10T00:00:00.000Z");

		await getAdminChatMessages({
			actorUserId: asUserId("admin-1"),
			chatId: asChatId("chat-1"),
			since: sinceDate,
		});

		expect(chatRepository.getByIdWithMessages).toHaveBeenCalledWith({
			chatId: asChatId("chat-1"),
			since: sinceDate,
		});
	});

	it("throws not_found error when chat does not exist", async () => {
		const chatRepository = buildChatRepository(false);
		const getAdminChatMessages = createGetAdminChatMessages({
			chatRepository,
			assertPermission: vi.fn().mockResolvedValue(undefined),
		});

		await expect(
			getAdminChatMessages({
				actorUserId: asUserId("admin-1"),
				chatId: asChatId("nonexistent-chat"),
			}),
		).rejects.toMatchObject({ code: "not_found:chat" });
	});
});

describe("notifyAdminOverrideOutcome use case", () => {
	const buildNotificationGateway = () => ({
		sendAdminAlert: vi.fn().mockResolvedValue(undefined),
	});

	it("notifies on successful acquisition", async () => {
		const notificationGateway = buildNotificationGateway();
		const notifyOutcome = createNotifyAdminOverrideOutcome({
			notificationGateway,
		});

		await notifyOutcome({
			adminEmail: normalizedEmailSchema.parse("admin@example.com"),
			acquireResult: { acquired: true },
		});

		expect(notificationGateway.sendAdminAlert).toHaveBeenCalledWith({
			title: "Admin Override Acquired",
			message: "admin@example.com acquired chat override",
		});
	});

	it("notifies on failed acquisition when held by another admin", async () => {
		const notificationGateway = buildNotificationGateway();
		const notifyOutcome = createNotifyAdminOverrideOutcome({
			notificationGateway,
		});

		await notifyOutcome({
			adminEmail: normalizedEmailSchema.parse("admin@example.com"),
			acquireResult: {
				acquired: false,
				heldBy: {
					adminId: asUserId("admin-2"),
					adminEmail: normalizedEmailSchema.parse("other@example.com"),
				},
			},
		});

		expect(notificationGateway.sendAdminAlert).toHaveBeenCalledWith({
			title: "Admin Override Failed",
			message: "Error: held by another admin",
		});
	});

	it("notifies on error with custom error message", async () => {
		const notificationGateway = buildNotificationGateway();
		const notifyOutcome = createNotifyAdminOverrideOutcome({
			notificationGateway,
		});

		await notifyOutcome({
			adminEmail: normalizedEmailSchema.parse("admin@example.com"),
			error: "Chat not found",
		});

		expect(notificationGateway.sendAdminAlert).toHaveBeenCalledWith({
			title: "Admin Override Failed",
			message: "Error: Chat not found",
		});
	});

	it("uses unknown admin when email not provided", async () => {
		const notificationGateway = buildNotificationGateway();
		const notifyOutcome = createNotifyAdminOverrideOutcome({
			notificationGateway,
		});

		await notifyOutcome({
			acquireResult: { acquired: true },
		});

		expect(notificationGateway.sendAdminAlert).toHaveBeenCalledWith({
			title: "Admin Override Acquired",
			message: "Unknown admin acquired chat override",
		});
	});

	it("uses unknown error when no result or error provided", async () => {
		const notificationGateway = buildNotificationGateway();
		const notifyOutcome = createNotifyAdminOverrideOutcome({
			notificationGateway,
		});

		await notifyOutcome({
			adminEmail: normalizedEmailSchema.parse("admin@example.com"),
		});

		expect(notificationGateway.sendAdminAlert).toHaveBeenCalledWith({
			title: "Admin Override Failed",
			message: "Error: unknown error",
		});
	});
});
