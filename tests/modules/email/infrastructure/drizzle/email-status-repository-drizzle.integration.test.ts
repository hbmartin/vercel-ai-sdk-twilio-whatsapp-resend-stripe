import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createEmailStatusRepositoryDrizzle } from "@/modules/email/infrastructure/drizzle/email-status-repository-drizzle";
import type { PgliteTestDatabase } from "@/tests/support/pglite-test-db";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

describe("email-status-repository-drizzle integration", () => {
	let testDb: PgliteTestDatabase;

	beforeAll(async () => {
		testDb = await createPgliteTestDatabase();
	}, 30_000);

	afterAll(async () => {
		await testDb.close();
	});

	beforeEach(async () => {
		await testDb.reset();
	});

	it("records successful send attempt with external id", async () => {
		const repo = createEmailStatusRepositoryDrizzle({ db: testDb.db });
		const record = await repo.recordSendAttempt({
			externalId: "re_123",
			status: "sent",
			metadata: { to: "alice@example.com", subject: "Welcome" },
		});

		expect(record.externalId).toBe("re_123");
		expect(record.status).toBe("sent");
		expect(record.metadata).toEqual({
			to: "alice@example.com",
			subject: "Welcome",
		});
	});

	it("records failed send attempt with null external id", async () => {
		const repo = createEmailStatusRepositoryDrizzle({ db: testDb.db });
		const record = await repo.recordSendAttempt({
			status: "failed",
			metadata: { reason: "invalid recipient" },
		});

		expect(record.externalId).toBeUndefined();
		expect(record.status).toBe("failed");
	});

	it("upsertStatusByExternalId inserts when no row exists", async () => {
		const repo = createEmailStatusRepositoryDrizzle({ db: testDb.db });
		const record = await repo.upsertStatusByExternalId({
			externalId: "re_upsert_1",
			status: "scheduled",
			metadata: { attempt: 1 },
		});

		expect(record.externalId).toBe("re_upsert_1");
		expect(record.status).toBe("scheduled");
		expect(record.metadata).toEqual({ attempt: 1 });
	});

	it("upsertStatusByExternalId updates existing row idempotently", async () => {
		const repo = createEmailStatusRepositoryDrizzle({ db: testDb.db });
		const first = await repo.upsertStatusByExternalId({
			externalId: "re_upsert_2",
			status: "sent",
			metadata: { phase: "first" },
		});
		const second = await repo.upsertStatusByExternalId({
			externalId: "re_upsert_2",
			status: "delivered",
			metadata: { phase: "second" },
		});

		expect(second.id).toBe(first.id);
		expect(second.status).toBe("delivered");
		expect(second.metadata).toEqual({ phase: "second" });

		const records = await repo.listRecent({ limit: 10 });
		expect(records).toHaveLength(1);
		expect(records[0]?.externalId).toBe("re_upsert_2");
	});

	it("listRecent returns rows ordered by lastUpdatedAt descending", async () => {
		const repo = createEmailStatusRepositoryDrizzle({ db: testDb.db });
		await repo.recordSendAttempt({
			externalId: "re_1",
			status: "sent",
			metadata: { to: "first@example.com" },
		});
		await repo.recordSendAttempt({
			externalId: "re_2",
			status: "sent",
			metadata: { to: "second@example.com" },
		});

		const records = await repo.listRecent({ limit: 10 });

		expect(records).toHaveLength(2);
		expect(records[0].externalId).toBe("re_2");
		expect(records[1].externalId).toBe("re_1");
	});

	it("listRecent filters by status", async () => {
		const repo = createEmailStatusRepositoryDrizzle({ db: testDb.db });
		await repo.recordSendAttempt({
			externalId: "re_sent",
			status: "sent",
			metadata: { to: "a@example.com" },
		});
		await repo.recordSendAttempt({
			externalId: "re_failed",
			status: "failed",
			metadata: { reason: "bounce" },
		});
		await repo.recordSendAttempt({
			externalId: "re_delivered",
			status: "delivered",
			metadata: { to: "b@example.com" },
		});

		const sentRecords = await repo.listRecent({ limit: 10, status: "sent" });

		expect(sentRecords).toHaveLength(1);
		expect(sentRecords[0].status).toBe("sent");
		expect(sentRecords[0].externalId).toBe("re_sent");
	});

	it("countByStatus aggregates counts per status", async () => {
		const repo = createEmailStatusRepositoryDrizzle({ db: testDb.db });
		await repo.recordSendAttempt({ externalId: "re_s1", status: "sent" });
		await repo.recordSendAttempt({ externalId: "re_s2", status: "sent" });
		await repo.recordSendAttempt({ externalId: "re_f1", status: "failed" });
		await repo.recordSendAttempt({
			externalId: "re_d1",
			status: "delivered",
		});

		const counts = await repo.countByStatus({ since: new Date(0) });

		expect(counts.sent).toBe(2);
		expect(counts.failed).toBe(1);
		expect(counts.delivered).toBe(1);
		expect(counts.opened).toBe(0);
		expect(counts.bounced).toBe(0);
		expect(counts.suppressed).toBe(0);
	});
});
