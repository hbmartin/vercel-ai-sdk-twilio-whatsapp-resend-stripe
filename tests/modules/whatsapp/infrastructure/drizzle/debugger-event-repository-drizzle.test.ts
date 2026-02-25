import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asTwilioSid } from "@/modules/whatsapp/domain";
import { createDebuggerEventRepository } from "@/modules/whatsapp/infrastructure/drizzle/debugger-event-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

describe("createDebuggerEventRepository", () => {
	let db: Awaited<ReturnType<typeof createPgliteTestDatabase>>;

	beforeAll(async () => {
		db = await createPgliteTestDatabase();
	});

	beforeEach(async () => {
		await db.truncate();
	});

	afterAll(async () => {
		await db.close();
	});

	it("persists and deduplicates events by twilioSid", async () => {
		const repo = createDebuggerEventRepository({ db: db.db });
		const twilioSid = asTwilioSid("NOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
		const receivedAt = new Date("2024-01-01T00:00:00.000Z");

		await repo.save({
			id: crypto.randomUUID(),
			twilioSid,
			level: "ERROR",
			errorCode: "30008",
			receivedAt,
		});
		await repo.save({
			id: crypto.randomUUID(),
			twilioSid,
			level: "ERROR",
			errorCode: "30008",
			receivedAt,
		});

		const rows = await repo.listRecent({ limit: 10 });
		expect(rows).toHaveLength(1);
		expect(rows[0]?.twilioSid).toBe(twilioSid);
	});

	it("counts by level for recent rows", async () => {
		const repo = createDebuggerEventRepository({ db: db.db });
		const since = new Date("2023-12-31T00:00:00.000Z");

		await repo.save({
			id: crypto.randomUUID(),
			twilioSid: asTwilioSid("NOBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB"),
			level: "WARNING",
			receivedAt: new Date("2024-01-01T00:00:00.000Z"),
		});
		await repo.save({
			id: crypto.randomUUID(),
			twilioSid: asTwilioSid("NOCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC"),
			level: "ERROR",
			receivedAt: new Date("2024-01-02T00:00:00.000Z"),
		});
		// Row older than `since` — should be excluded from counts
		await repo.save({
			id: crypto.randomUUID(),
			twilioSid: asTwilioSid("NODDDDDDDDDDDDDDDDDDDDDDDDDDDDDD"),
			level: "ERROR",
			receivedAt: new Date("2023-06-01T00:00:00.000Z"),
		});

		const counts = await repo.countByLevel({ since });
		expect(counts.ERROR).toBe(1);
		expect(counts.WARNING).toBe(1);
	});
});
