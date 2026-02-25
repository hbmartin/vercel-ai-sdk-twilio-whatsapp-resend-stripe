import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { normalizedEmailSchema } from "@/modules/kernel";
import { toE164PhoneNumber } from "@/modules/kernel/domain/phone";
import { user as userTable } from "@/modules/kernel/infrastructure/db/schema";
import { createUserRepository } from "@/modules/users/infrastructure/drizzle/user-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

describe("createUserRepository", () => {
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

	it("gets users by email and phone", async () => {
		const repo = createUserRepository({ db: db.db });
		const email = normalizedEmailSchema.parse("repo-user@example.com");
		const phone = toE164PhoneNumber("+15551234567");

		const created = await repo.create({
			name: "Repo User",
			email,
			phone,
			kind: "internal",
			hashedPassword: "hashed",
		});

		const byEmail = await repo.getByEmail(email);
		const byPhone = await repo.getByPhone(phone);
		expect(byEmail?.id).toBe(created.id);
		expect(byPhone?.id).toBe(created.id);
	});

	it("returns external users by external refs", async () => {
		const externalId = crypto.randomUUID();
		await db.db.insert(userTable).values({
			id: externalId,
			name: "External User",
			email: normalizedEmailSchema.parse("external@example.com"),
			phone: toE164PhoneNumber("+15550000000"),
			kind: "external",
			status: "active",
			externalSource: "attio",
			externalRef: "attio-1",
			password: null,
			lastExternalVerificationAt: new Date("2024-01-01T00:00:00.000Z"),
		});

		const repo = createUserRepository({ db: db.db });
		const byRef = await repo.getByExternalRef("attio", "attio-1");
		const list = await repo.getUsersByExternalRefs("attio", [
			"attio-1",
			"missing",
		]);

		expect(byRef?.id).toBe(externalId);
		expect(list).toHaveLength(1);
		expect(list[0]?.id).toBe(externalId);
	});

	it("returns not_found when updating a missing user", async () => {
		const repo = createUserRepository({ db: db.db });
		const result = await repo.update({
			id: crypto.randomUUID(),
			name: "Missing User",
		});

		expect(result).toEqual({ outcome: "not_found" });
	});
});
