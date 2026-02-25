import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import {
	asEventExternalRef,
	asEventExternalSource,
} from "@/modules/events/domain";
import { createEventRsvpRepository } from "@/modules/events/infrastructure/drizzle/event-rsvp-repository-drizzle";
import type { Logger } from "@/modules/kernel/observability";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";
import { createUser } from "@/tests/support/test-data-builders";

function createTestLogger(): Logger {
	return {
		debug: vi.fn(),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	};
}

describe("createEventRsvpRepository", () => {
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

	it("logs recorded when a new RSVP row is inserted", async () => {
		const logger = createTestLogger();
		const repository = createEventRsvpRepository({ db: db.db, logger });
		const user = await createUser(db);
		const eventExternalSource = asEventExternalSource("attio");
		const eventExternalRef = asEventExternalRef("event-1");

		await repository.recordRsvp({
			userId: user.id,
			eventExternalSource,
			eventExternalRef,
		});

		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "events.rsvp.recorded",
				details: expect.objectContaining({
					userId: user.id,
					eventExternalSource,
					eventExternalRef,
				}),
			}),
		);

		const counts = await repository.countByEvent();
		expect(counts.get("attio:event-1")).toBe(1);
	});

	it("logs duplicate when RSVP insert is ignored by conflict", async () => {
		const logger = createTestLogger();
		const repository = createEventRsvpRepository({ db: db.db, logger });
		const user = await createUser(db);
		const eventExternalSource = asEventExternalSource("attio");
		const eventExternalRef = asEventExternalRef("event-1");

		await repository.recordRsvp({
			userId: user.id,
			eventExternalSource,
			eventExternalRef,
		});
		await repository.recordRsvp({
			userId: user.id,
			eventExternalSource,
			eventExternalRef,
		});

		expect(logger.info).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				event: "events.rsvp.duplicate",
			}),
		);

		const eventRsvps = await repository.listByEvent({
			eventExternalSource,
			eventExternalRef,
		});
		expect(eventRsvps).toHaveLength(1);
		expect(eventRsvps[0]?.userId).toBe(user.id);
	});
});
