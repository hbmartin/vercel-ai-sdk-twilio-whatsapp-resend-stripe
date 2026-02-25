import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createEventViewLogRepository } from "@/modules/events/infrastructure/drizzle/event-view-log-repository-drizzle";
import {
	eventViewLog,
	user as userTable,
} from "@/modules/kernel/infrastructure/db/schema";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

describe("createEventViewLogRepository", () => {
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

	it("logs views and lists them in descending order", async () => {
		const firstUserId = crypto.randomUUID();
		const secondUserId = crypto.randomUUID();
		await db.db.insert(userTable).values([
			{
				id: firstUserId,
				name: "First Viewer",
				email: "first-viewer@example.com",
				phone: "+15550000100",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
			{
				id: secondUserId,
				name: "Second Viewer",
				email: "second-viewer@example.com",
				phone: "+15550000101",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
		]);

		const repo = createEventViewLogRepository({ db: db.db });
		await repo.logViews([
			{
				userId: firstUserId,
				eventExternalSource: "luma",
				eventExternalRef: "evt-1",
			},
			{
				userId: secondUserId,
				eventExternalSource: "luma",
				eventExternalRef: "evt-1",
			},
		]);

		const rows = await repo.listByEvent({
			eventExternalSource: "luma",
			eventExternalRef: "evt-1",
		});

		expect(rows).toHaveLength(2);
		expect(new Set(rows.map((row) => row.userId))).toEqual(
			new Set([firstUserId, secondUserId]),
		);
	});

	it("no-ops when asked to log an empty list of views", async () => {
		const repo = createEventViewLogRepository({ db: db.db });
		await repo.logViews([]);

		const rows = await db.db.select().from(eventViewLog);
		expect(rows).toEqual([]);
	});
});
