import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDebuggerEventRepository } from "@/modules/whatsapp/infrastructure/drizzle/debugger-event-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

const buildEvent = (
	overrides: Partial<
		Parameters<ReturnType<typeof createDebuggerEventRepository>["save"]>[0]
	> = {},
) => ({
	id: "00000000-0000-0000-0000-000000000001",
	twilioSid: "NO00000000000000000000000000000123",
	level: "ERROR" as const,
	errorCode: "11200",
	resourceSid: "CAxxx",
	moreInfoUrl: "https://twilio.com/docs/errors/11200",
	webhookDetails: { request: { url: "https://example.com" } },
	receivedAt: new Date("2024-03-01T10:00:00Z"),
	...overrides,
});

describe("debugger event repository (drizzle)", () => {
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

	it("saves and lists recent debugger events", async () => {
		const repo = createDebuggerEventRepository({ db: db.db });
		const event = buildEvent();

		await repo.save(event);

		const results = await repo.listRecent({ limit: 10 });

		expect(results).toHaveLength(1);
		expect(results[0]?.twilioSid).toBe(event.twilioSid);
	});

	it("ignores duplicate twilioSid on save", async () => {
		const repo = createDebuggerEventRepository({ db: db.db });
		const event = buildEvent();

		await repo.save(event);
		await repo.save({
			...event,
			id: "00000000-0000-0000-0000-000000000002",
		});

		const results = await repo.listRecent({ limit: 10 });
		expect(results).toHaveLength(1);
	});

	it("counts events by level since a timestamp", async () => {
		const repo = createDebuggerEventRepository({ db: db.db });

		await repo.save(
			buildEvent({
				id: "00000000-0000-0000-0000-000000000003",
				level: "ERROR",
			}),
		);
		await repo.save(
			buildEvent({
				id: "00000000-0000-0000-0000-000000000004",
				twilioSid: "NO00000000000000000000000000000456",
				level: "WARNING",
			}),
		);

		const counts = await repo.countByLevel({
			since: new Date("2024-03-01T00:00:00Z"),
		});

		expect(counts.ERROR).toBe(1);
		expect(counts.WARNING).toBe(1);
	});
});
