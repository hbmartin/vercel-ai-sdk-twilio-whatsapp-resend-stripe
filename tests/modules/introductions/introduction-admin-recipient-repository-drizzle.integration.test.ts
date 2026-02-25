import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { PERMISSION_KEYS } from "@/modules/admin/domain/permissions";
import { createIntroductionAdminRecipientRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/introduction-admin-recipient-repository-drizzle";
import {
	adminActionPermission as adminActionPermissionTable,
	user as userTable,
} from "@/modules/kernel/infrastructure/db/schema";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

describe("createIntroductionAdminRecipientRepositoryDrizzle", () => {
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

	function insertUser(overrides: { id: string; email: string; phone: string }) {
		return db.db.insert(userTable).values({
			id: overrides.id,
			name: "Test User",
			email: overrides.email,
			phone: overrides.phone,
			kind: "internal",
			status: "active",
			password: "hashed",
		});
	}

	function insertPermission(overrides: {
		userId: string;
		permissionKey: string;
		scopeType: string;
		revokedAt?: Date | null;
	}) {
		return db.db.insert(adminActionPermissionTable).values({
			userId: overrides.userId,
			permissionKey: overrides.permissionKey,
			scopeType: overrides.scopeType,
			revokedAt: overrides.revokedAt ?? null,
		});
	}

	it("returns users with INTRODUCTIONS_WRITE permission and global scope", async () => {
		const userId = crypto.randomUUID();
		await insertUser({
			id: userId,
			email: "admin@example.com",
			phone: "+15550000001",
		});
		await insertPermission({
			userId,
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_WRITE,
			scopeType: "global",
		});

		const repo = createIntroductionAdminRecipientRepositoryDrizzle({
			db: db.db,
		});
		const recipients = await repo.listRecipients();

		expect(recipients).toHaveLength(1);
		expect(recipients[0]).toEqual({
			userId,
			email: "admin@example.com",
		});
	});

	it("excludes revoked permissions", async () => {
		const userId = crypto.randomUUID();
		await insertUser({
			id: userId,
			email: "revoked@example.com",
			phone: "+15550000002",
		});
		await insertPermission({
			userId,
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_WRITE,
			scopeType: "global",
			revokedAt: new Date("2025-01-01T00:00:00.000Z"),
		});

		const repo = createIntroductionAdminRecipientRepositoryDrizzle({
			db: db.db,
		});
		const recipients = await repo.listRecipients();

		expect(recipients).toEqual([]);
	});

	it("excludes permissions with non-global scope", async () => {
		const userId = crypto.randomUUID();
		await insertUser({
			id: userId,
			email: "org-only@example.com",
			phone: "+15550000003",
		});
		await insertPermission({
			userId,
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_WRITE,
			scopeType: "org",
		});

		const repo = createIntroductionAdminRecipientRepositoryDrizzle({
			db: db.db,
		});
		const recipients = await repo.listRecipients();

		expect(recipients).toEqual([]);
	});

	it("excludes users with a different permission key", async () => {
		const userId = crypto.randomUUID();
		await insertUser({
			id: userId,
			email: "other-perm@example.com",
			phone: "+15550000004",
		});
		await insertPermission({
			userId,
			permissionKey: PERMISSION_KEYS.ACCESS_READ,
			scopeType: "global",
		});

		const repo = createIntroductionAdminRecipientRepositoryDrizzle({
			db: db.db,
		});
		const recipients = await repo.listRecipients();

		expect(recipients).toEqual([]);
	});

	it("de-duplicates by userId when active and revoked permissions exist for same user", async () => {
		const userId = crypto.randomUUID();
		await insertUser({
			id: userId,
			email: "duped@example.com",
			phone: "+15550000005",
		});
		// Active permission (included by query)
		await insertPermission({
			userId,
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_WRITE,
			scopeType: "global",
		});
		// Revoked permission (excluded by revokedAt IS NULL filter)
		await insertPermission({
			userId,
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_WRITE,
			scopeType: "global",
			revokedAt: new Date("2025-01-01T00:00:00.000Z"),
		});

		const repo = createIntroductionAdminRecipientRepositoryDrizzle({
			db: db.db,
		});
		const recipients = await repo.listRecipients();

		expect(recipients).toHaveLength(1);
		expect(recipients[0]?.userId).toBe(userId);
	});

	it("returns multiple distinct users", async () => {
		const userId1 = crypto.randomUUID();
		const userId2 = crypto.randomUUID();
		await db.db.insert(userTable).values([
			{
				id: userId1,
				name: "User 1",
				email: "user1@example.com",
				phone: "+15550000006",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
			{
				id: userId2,
				name: "User 2",
				email: "user2@example.com",
				phone: "+15550000007",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
		]);
		await insertPermission({
			userId: userId1,
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_WRITE,
			scopeType: "global",
		});
		await insertPermission({
			userId: userId2,
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_WRITE,
			scopeType: "global",
		});

		const repo = createIntroductionAdminRecipientRepositoryDrizzle({
			db: db.db,
		});
		const recipients = await repo.listRecipients();

		expect(recipients).toHaveLength(2);
		const ids = recipients.map((r) => r.userId).sort();
		expect(ids).toEqual([userId1, userId2].sort());
	});

	it("logs error and throws DatabaseError on DB failure", async () => {
		// Drop the permission table to induce a DB error
		await db.client.exec('DROP TABLE "AdminActionPermission" CASCADE');

		const logger = {
			debug: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
		};
		const brokenRepo = createIntroductionAdminRecipientRepositoryDrizzle({
			db: db.db,
			logger,
		});

		await expect(brokenRepo.listRecipients()).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "introductions.admin-recipients.list_failed",
			}),
		);
	});
});
