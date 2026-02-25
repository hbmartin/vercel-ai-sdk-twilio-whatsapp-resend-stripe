import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createEmailStatusRepositoryDrizzle } from "@/modules/email/infrastructure/drizzle/email-status-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

describe("createEmailStatusRepositoryDrizzle", () => {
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

	it("records send attempts and lists recent statuses", async () => {
		const repo = createEmailStatusRepositoryDrizzle({ db: db.db });

		await repo.recordSendAttempt({
			recordId: crypto.randomUUID(),
			externalId: "mail-1",
			status: "sent",
			metadata: { provider: "resend" },
			createdAt: new Date("2024-01-01T00:00:00.000Z"),
		});

		const rows = await repo.listRecent({ limit: 10 });
		expect(rows).toHaveLength(1);
		expect(rows[0]?.externalId).toBe("mail-1");
		expect(rows[0]?.status).toBe("sent");
	});

	it("upserts by external id and updates counts by status", async () => {
		const repo = createEmailStatusRepositoryDrizzle({ db: db.db });
		await repo.upsertStatusByExternalId({
			externalId: "mail-2",
			status: "sent",
			metadata: { attempt: 1 },
			createdAt: new Date("2024-01-01T00:00:00.000Z"),
		});
		await repo.upsertStatusByExternalId({
			externalId: "mail-2",
			status: "delivered",
			metadata: { attempt: 2 },
			createdAt: new Date("2024-01-02T00:00:00.000Z"),
		});

		const rows = await repo.listRecent({ limit: 10 });
		expect(rows).toHaveLength(1);
		expect(rows[0]?.status).toBe("delivered");

		const counts = await repo.countByStatus({
			since: new Date("2023-12-31T00:00:00.000Z"),
		});
		expect(counts.delivered).toBe(1);
	});
});
