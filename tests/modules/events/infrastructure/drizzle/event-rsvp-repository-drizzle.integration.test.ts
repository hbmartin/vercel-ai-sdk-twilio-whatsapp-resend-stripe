import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createEventRsvpRepository } from "@/modules/events/infrastructure/drizzle/event-rsvp-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";
import { createUser } from "@/tests/support/test-data-builders";

describe("event RSVP repository (drizzle)", () => {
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

	it("counts RSVPs grouped by event", async () => {
		const userOne = await createUser(db);
		const userTwo = await createUser(db);
		const repo = createEventRsvpRepository({ db: db.db });

		await repo.recordRsvp({
			userId: userOne.id,
			eventExternalSource: "attio",
			eventExternalRef: "event-a",
		});
		await repo.recordRsvp({
			userId: userTwo.id,
			eventExternalSource: "attio",
			eventExternalRef: "event-a",
		});
		await repo.recordRsvp({
			userId: userOne.id,
			eventExternalSource: "attio",
			eventExternalRef: "event-b",
		});

		const counts = await repo.countByEvent();
		expect(counts.get("attio:event-a")).toBe(2);
		expect(counts.get("attio:event-b")).toBe(1);
	});

	it("lists RSVPs for a specific event ordered by RSVP timestamp", async () => {
		const userOne = await createUser(db);
		const userTwo = await createUser(db);
		const repo = createEventRsvpRepository({ db: db.db });

		await repo.recordRsvp({
			userId: userOne.id,
			eventExternalSource: "attio",
			eventExternalRef: "event-c",
		});
		await repo.recordRsvp({
			userId: userTwo.id,
			eventExternalSource: "attio",
			eventExternalRef: "event-c",
		});

		const records = await repo.listByEvent({
			eventExternalSource: "attio",
			eventExternalRef: "event-c",
		});

		expect(records).toHaveLength(2);
		expect(records[0]?.userId).toBe(userOne.id);
		expect(records[1]?.userId).toBe(userTwo.id);
		expect(records[0]?.userName).toBe(userOne.name);
	});
});
