import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTemplateConfigurationRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/template-configuration-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

describe("template-configuration-repository (drizzle integration)", () => {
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

	it("inserts a new template configuration via upsert", async () => {
		const repo = createTemplateConfigurationRepositoryDrizzle({ db: db.db });

		await repo.upsert({
			actionKey: "consent_request",
			contentSid: "HX0001",
			description: "Consent request template",
		});

		const record = await repo.getByActionKey({
			actionKey: "consent_request",
		});

		expect(record).toBeDefined();
		expect(record?.actionKey).toBe("consent_request");
		expect(record?.contentSid).toBe("HX0001");
		expect(record?.description).toBe("Consent request template");
		expect(record?.createdAt).toBeInstanceOf(Date);
		expect(record?.updatedAt).toBeInstanceOf(Date);
	});

	it("updates an existing template configuration via upsert", async () => {
		const repo = createTemplateConfigurationRepositoryDrizzle({ db: db.db });

		await repo.upsert({
			actionKey: "consent_request",
			contentSid: "HX0001",
			description: "Original description",
		});

		await repo.upsert({
			actionKey: "consent_request",
			contentSid: "HX0002",
			description: "Updated description",
		});

		const record = await repo.getByActionKey({
			actionKey: "consent_request",
		});

		expect(record?.contentSid).toBe("HX0002");
		expect(record?.description).toBe("Updated description");
	});

	it("returns undefined for non-existent action key", async () => {
		const repo = createTemplateConfigurationRepositoryDrizzle({ db: db.db });

		const record = await repo.getByActionKey({
			actionKey: "nonexistent",
		});

		expect(record).toBeUndefined();
	});
});
