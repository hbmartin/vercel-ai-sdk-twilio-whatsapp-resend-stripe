import { seed } from "drizzle-seed";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/modules/kernel/infrastructure/db/schema";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

describe("drizzle seed", () => {
	const testDb = createPgliteTestDatabase();
	let db: Awaited<typeof testDb>;
	const seedInternalUsers = (params: { count: number; seed: number }) =>
		seed(db.db, { user: schema.user }, params).refine((funcs) => ({
			user: {
				columns: {
					kind: funcs.default({ defaultValue: "internal" }),
					externalSource: funcs.default({ defaultValue: null }),
					externalRef: funcs.default({ defaultValue: null }),
					lastExternalVerificationAt: funcs.default({ defaultValue: null }),
				},
			},
		}));

	beforeAll(async () => {
		db = await testDb;
	});

	beforeEach(async () => {
		await db.truncate();
	});

	afterAll(async () => {
		await db.close();
	});

	it("creates bulk data with seed helper", async () => {
		await seedInternalUsers({ count: 5, seed: 12_345 });

		const users = await db.db.select().from(schema.user);

		expect(users).toHaveLength(5);
	});

	it("produces deterministic results with fixed seed", async () => {
		await seedInternalUsers({ count: 3, seed: 99_999 });
		const firstRun = await db.db.select().from(schema.user);

		await db.truncate();

		await seedInternalUsers({ count: 3, seed: 99_999 });
		const secondRun = await db.db.select().from(schema.user);

		expect(firstRun.map((user) => user.email)).toEqual(
			secondRun.map((user) => user.email),
		);
	});
});
