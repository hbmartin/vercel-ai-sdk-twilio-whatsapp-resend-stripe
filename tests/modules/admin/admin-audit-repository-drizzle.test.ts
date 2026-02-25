import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PERMISSION_KEYS } from "@/modules/admin/domain/permissions";
import { createAdminAuditRepository } from "@/modules/admin/infrastructure/drizzle/admin-audit-repository-drizzle";
import {
	adminActionPermission,
	user as userTable,
} from "@/modules/kernel/infrastructure/db/schema";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

describe("createAdminAuditRepository", () => {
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

	it("returns grant and revoke audit entries", async () => {
		const targetUserId = crypto.randomUUID();
		const actorUserId = crypto.randomUUID();
		await db.db.insert(userTable).values([
			{
				id: targetUserId,
				name: "Target",
				email: "target@example.com",
				phone: "+15550000001",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
			{
				id: actorUserId,
				name: "Actor",
				email: "actor@example.com",
				phone: "+15550000002",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
		]);
		await db.db.insert(adminActionPermission).values({
			id: crypto.randomUUID(),
			userId: targetUserId,
			permissionKey: PERMISSION_KEYS.ACCESS_READ,
			scopeType: "global",
			scopeId: null,
			grantedAt: new Date("2024-01-01T00:00:00.000Z"),
			grantedBy: actorUserId,
			revokedAt: new Date("2024-01-02T00:00:00.000Z"),
			revokedBy: actorUserId,
		});

		const repo = createAdminAuditRepository({ db: db.db });
		const result = await repo.getAuditLog({ page: 1, limit: 10 });
		expect(result.total).toBe(1);
		expect(result.entries[0]?.action).toBe("revoke");
		expect(result.entries[0]?.targetUserId).toBe(targetUserId);
	});

	it("filters grant actions and includes actor metadata", async () => {
		const targetUserId = crypto.randomUUID();
		const actorUserId = crypto.randomUUID();
		await db.db.insert(userTable).values([
			{
				id: targetUserId,
				name: "Grant Target",
				email: "grant-target@example.com",
				phone: "+15550000011",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
			{
				id: actorUserId,
				name: "Grant Actor",
				email: "grant-actor@example.com",
				phone: "+15550000012",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
		]);

		await db.db.insert(adminActionPermission).values([
			{
				id: crypto.randomUUID(),
				userId: targetUserId,
				permissionKey: PERMISSION_KEYS.ACCESS_READ,
				scopeType: "project",
				scopeId: "project-1",
				grantedAt: new Date("2024-02-01T00:00:00.000Z"),
				grantedBy: actorUserId,
				revokedAt: null,
				revokedBy: null,
			},
			{
				id: crypto.randomUUID(),
				userId: targetUserId,
				permissionKey: PERMISSION_KEYS.ACCESS_READ,
				scopeType: "global",
				scopeId: null,
				grantedAt: new Date("2024-02-02T00:00:00.000Z"),
				grantedBy: actorUserId,
				revokedAt: new Date("2024-02-03T00:00:00.000Z"),
				revokedBy: actorUserId,
			},
		]);

		const repo = createAdminAuditRepository({ db: db.db });
		const result = await repo.getAuditLog({
			page: 1,
			limit: 10,
			action: "grant",
		});

		expect(result.total).toBe(1);
		expect(result.entries[0]).toMatchObject({
			action: "grant",
			targetUserId,
			actorUserId,
			actorUserEmail: "grant-actor@example.com",
			scopeType: "project",
			scopeId: "project-1",
		});
	});
});
