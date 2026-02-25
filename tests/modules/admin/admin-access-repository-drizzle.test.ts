import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PERMISSION_KEYS } from "@/modules/admin/domain/permissions";
import { createAdminAccessRepository } from "@/modules/admin/infrastructure/drizzle/admin-access-repository-drizzle";
import {
	adminActionPermission,
	user as userTable,
} from "@/modules/kernel/infrastructure/db/schema";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

describe("createAdminAccessRepository", () => {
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

	it("returns users and grouped permissions", async () => {
		const userId = crypto.randomUUID();
		await db.db.insert(userTable).values({
			id: userId,
			name: "Admin User",
			email: "admin-user@example.com",
			phone: "+15551110000",
			kind: "internal",
			status: "active",
			password: "hashed",
		});
		await db.db.insert(adminActionPermission).values({
			id: crypto.randomUUID(),
			userId,
			permissionKey: PERMISSION_KEYS.ACCESS_READ,
			scopeType: "global",
			scopeId: null,
			grantedAt: new Date("2024-01-01T00:00:00.000Z"),
			grantedBy: null,
			revokedAt: null,
			revokedBy: null,
		});

		const repo = createAdminAccessRepository({ db: db.db });
		const result = await repo.listAccessUsers({ page: 1, limit: 10 });
		expect(result.users.total).toBe(1);
		expect(result.users.users[0]?.id).toBe(userId);
		expect(result.permissions[0]?.permissions[0]?.permissionKey).toBe(
			PERMISSION_KEYS.ACCESS_READ,
		);
	});

	it("returns empty result when no access users exist", async () => {
		const repo = createAdminAccessRepository({ db: db.db });
		const result = await repo.listAccessUsers({ page: 1, limit: 10 });

		expect(result).toEqual({
			users: { users: [], total: 0 },
			permissions: [],
		});
	});

	it("skips invalid permissions while still returning users", async () => {
		const userId = crypto.randomUUID();
		await db.db.insert(userTable).values({
			id: userId,
			name: "Invalid Permission User",
			email: "invalid-permission-user@example.com",
			phone: "+15551110001",
			kind: "internal",
			status: "active",
			password: "hashed",
		});
		await db.db.insert(adminActionPermission).values({
			id: crypto.randomUUID(),
			userId,
			permissionKey: "invalid_permission_key",
			scopeType: "global",
			scopeId: null,
			grantedAt: new Date("2024-01-01T00:00:00.000Z"),
			grantedBy: null,
			revokedAt: null,
			revokedBy: null,
		});

		const repo = createAdminAccessRepository({ db: db.db });
		const result = await repo.listAccessUsers({ page: 1, limit: 10 });

		expect(result.users.users).toHaveLength(1);
		expect(result.permissions).toEqual([]);
	});
});
