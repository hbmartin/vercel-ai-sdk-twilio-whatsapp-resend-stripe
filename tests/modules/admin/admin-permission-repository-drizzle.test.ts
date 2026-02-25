import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PERMISSION_KEYS } from "@/modules/admin/domain/permissions";
import { createAdminPermissionRepository } from "@/modules/admin/infrastructure/drizzle/admin-permission-repository-drizzle";
import { user as userTable } from "@/modules/kernel/infrastructure/db/schema";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

describe("createAdminPermissionRepository", () => {
	const testDb = createPgliteTestDatabase();
	let db: Awaited<typeof testDb>;

	beforeAll(async () => {
		db = await testDb;
	});

	beforeEach(async () => {
		await db.truncate();
	});

	afterAll(async () => {
		await db.close();
	});

	it("grants, lists and revokes global permissions", async () => {
		const userId = crypto.randomUUID();
		await db.db.insert(userTable).values({
			id: userId,
			name: "Permission User",
			email: "permission@example.com",
			phone: "+15550000003",
			kind: "internal",
			status: "active",
			password: "hashed",
		});

		const repo = createAdminPermissionRepository({ db: db.db });
		const granted = await repo.grantPermission({
			userId,
			permissionKey: PERMISSION_KEYS.ACCESS_READ,
			scope: { scopeType: "global" },
			grantedBy: undefined,
		});

		expect(granted.wasCreated).toBe(true);
		const listed = await repo.listActivePermissionsByUser(userId);
		expect(listed).toHaveLength(1);

		const revoked = await repo.revokePermission({
			userId,
			permissionKey: PERMISSION_KEYS.ACCESS_READ,
			scope: { scopeType: "global" },
			revokedBy: undefined,
		});
		expect(revoked).toBe(true);

		const afterRevoke = await repo.listActivePermissionsByUser(userId);
		expect(afterRevoke).toEqual([]);
	});

	it("returns existing assignment when granting duplicate active permission", async () => {
		const userId = crypto.randomUUID();
		await db.db.insert(userTable).values({
			id: userId,
			name: "Permission User",
			email: "duplicate@example.com",
			phone: "+15550000004",
			kind: "internal",
			status: "active",
			password: "hashed",
		});

		const repo = createAdminPermissionRepository({ db: db.db });
		const firstGrant = await repo.grantPermission({
			userId,
			permissionKey: PERMISSION_KEYS.USERS_READ,
			scope: { scopeType: "global" },
			grantedBy: undefined,
		});
		const duplicateGrant = await repo.grantPermission({
			userId,
			permissionKey: PERMISSION_KEYS.USERS_READ,
			scope: { scopeType: "global" },
			grantedBy: undefined,
		});

		expect(firstGrant.wasCreated).toBe(true);
		expect(duplicateGrant.wasCreated).toBe(false);
		expect(duplicateGrant.assignment.id).toBe(firstGrant.assignment.id);
	});

	it("revokes only when user is not the last permission holder", async () => {
		const primaryUserId = crypto.randomUUID();
		const secondaryUserId = crypto.randomUUID();

		await db.db.insert(userTable).values([
			{
				id: primaryUserId,
				name: "Primary User",
				email: "primary@example.com",
				phone: "+15550000005",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
			{
				id: secondaryUserId,
				name: "Secondary User",
				email: "secondary@example.com",
				phone: "+15550000006",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
		]);

		const repo = createAdminPermissionRepository({ db: db.db });
		const scope = { scopeType: "global" } as const;

		const notFound = await repo.revokeIfNotLastHolder({
			userId: primaryUserId,
			permissionKey: PERMISSION_KEYS.SUBSCRIPTIONS_READ,
			scope,
			revokedBy: undefined,
		});
		expect(notFound.outcome).toBe("not_found");

		await repo.grantPermission({
			userId: primaryUserId,
			permissionKey: PERMISSION_KEYS.SUBSCRIPTIONS_READ,
			scope,
			grantedBy: undefined,
		});

		const isLastHolder = await repo.revokeIfNotLastHolder({
			userId: primaryUserId,
			permissionKey: PERMISSION_KEYS.SUBSCRIPTIONS_READ,
			scope,
			revokedBy: undefined,
		});
		expect(isLastHolder.outcome).toBe("is_last_holder");

		await repo.grantPermission({
			userId: secondaryUserId,
			permissionKey: PERMISSION_KEYS.SUBSCRIPTIONS_READ,
			scope,
			grantedBy: undefined,
		});

		const revoked = await repo.revokeIfNotLastHolder({
			userId: primaryUserId,
			permissionKey: PERMISSION_KEYS.SUBSCRIPTIONS_READ,
			scope,
			revokedBy: undefined,
		});
		expect(revoked.outcome).toBe("revoked");
	});

	it("lists users with active permissions grouped by user", async () => {
		const firstUserId = crypto.randomUUID();
		const secondUserId = crypto.randomUUID();
		await db.db.insert(userTable).values([
			{
				id: firstUserId,
				name: "First User",
				email: "first@example.com",
				phone: "+15550000007",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
			{
				id: secondUserId,
				name: "Second User",
				email: "second@example.com",
				phone: "+15550000008",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
		]);

		const repo = createAdminPermissionRepository({ db: db.db });
		await repo.grantPermission({
			userId: firstUserId,
			permissionKey: PERMISSION_KEYS.ACCESS_READ,
			scope: { scopeType: "global" },
			grantedBy: undefined,
		});
		await repo.grantPermission({
			userId: firstUserId,
			permissionKey: PERMISSION_KEYS.SUBSCRIPTIONS_READ,
			scope: { scopeType: "org", scopeId: "org-1" },
			grantedBy: undefined,
		});
		await repo.grantPermission({
			userId: secondUserId,
			permissionKey: PERMISSION_KEYS.EVENTS_WRITE,
			scope: { scopeType: "global" },
			grantedBy: undefined,
		});

		const grouped = await repo.listUsersWithActivePermissions();
		expect(grouped).toHaveLength(2);
		expect(
			grouped.find((entry) => entry.userId === firstUserId)?.permissions,
		).toHaveLength(2);
		expect(
			grouped.find((entry) => entry.userId === secondUserId)?.permissions,
		).toHaveLength(1);
	});

	it("counts active holders by global and organization scope", async () => {
		const firstUserId = crypto.randomUUID();
		const secondUserId = crypto.randomUUID();
		await db.db.insert(userTable).values([
			{
				id: firstUserId,
				name: "First Holder",
				email: "holder-1@example.com",
				phone: "+15550000009",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
			{
				id: secondUserId,
				name: "Second Holder",
				email: "holder-2@example.com",
				phone: "+15550000010",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
		]);

		const repo = createAdminPermissionRepository({ db: db.db });
		await repo.grantPermission({
			userId: firstUserId,
			permissionKey: PERMISSION_KEYS.USERS_READ,
			scope: { scopeType: "global" },
			grantedBy: undefined,
		});
		await repo.grantPermission({
			userId: secondUserId,
			permissionKey: PERMISSION_KEYS.USERS_READ,
			scope: { scopeType: "org", scopeId: "org-2" },
			grantedBy: undefined,
		});

		const globalCount = await repo.countActiveHolders(
			PERMISSION_KEYS.USERS_READ,
			{ scopeType: "global" },
		);
		const organizationCount = await repo.countActiveHolders(
			PERMISSION_KEYS.USERS_READ,
			{ scopeType: "org", scopeId: "org-2" },
		);

		expect(globalCount).toBe(1);
		expect(organizationCount).toBe(1);
	});

	it("supports withTransaction and persists writes from transactional repo", async () => {
		const userId = crypto.randomUUID();
		await db.db.insert(userTable).values({
			id: userId,
			name: "Transactional User",
			email: "tx-user@example.com",
			phone: "+15550000011",
			kind: "internal",
			status: "active",
			password: "hashed",
		});

		const repo = createAdminPermissionRepository({ db: db.db });
		await repo.withTransaction(async (transactionalRepo) => {
			await transactionalRepo.grantPermission({
				userId,
				permissionKey: PERMISSION_KEYS.MESSAGES_WRITE,
				scope: { scopeType: "global" },
				grantedBy: undefined,
			});
		});

		const listed = await repo.listActivePermissionsByUser(userId);
		expect(listed).toHaveLength(1);
		expect(listed[0]?.permissionKey).toBe(PERMISSION_KEYS.MESSAGES_WRITE);
	});
});
