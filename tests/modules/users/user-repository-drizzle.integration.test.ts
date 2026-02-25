import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { NormalizedEmail } from "@/modules/kernel";
import {
	asUserId,
	toE164PhoneNumber,
	toUserName,
} from "@/modules/kernel/domain";
import type {
	ExternalCreateUserParams,
	InternalCreateUserParams,
} from "@/modules/users/application/ports/user-repository";
import {
	asExternalRef,
	externalServiceIdSchema,
} from "@/modules/users/domain/external-service";
import { createUserRepository } from "@/modules/users/infrastructure/drizzle/user-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

const createTestUser = (): InternalCreateUserParams & { e164Phone: string } => {
	const e164Phone = `+1${Math.floor(Math.random() * 9_000_000_000 + 1_000_000_000)}`;
	return {
		kind: "internal",
		name: toUserName(`Test User ${crypto.randomUUID().slice(0, 8)}`),
		email:
			`user-${crypto.randomUUID()}@example.com`.toLowerCase() as NormalizedEmail,
		phone: toE164PhoneNumber(e164Phone),
		e164Phone,
		hashedPassword: `hashed-${crypto.randomUUID()}`,
	};
};

const createTestExternalUser = (
	params: Pick<ExternalCreateUserParams, "externalSource" | "externalRef">,
): ExternalCreateUserParams => {
	const e164Phone = `+1${Math.floor(Math.random() * 9_000_000_000 + 1_000_000_000)}`;
	return {
		kind: "external",
		name: toUserName(`External User ${crypto.randomUUID().slice(0, 8)}`),
		email:
			`external-user-${crypto.randomUUID()}@example.com`.toLowerCase() as NormalizedEmail,
		phone: toE164PhoneNumber(e164Phone),
		externalSource: params.externalSource,
		externalRef: params.externalRef,
		lastExternalVerificationAt: new Date("2026-01-01T00:00:00.000Z"),
	};
};

describe("user repository (drizzle)", () => {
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

	it("creates a user and reads it back", async () => {
		const repo = createUserRepository({ db: db.db });
		const user = createTestUser();

		const created = await repo.create(user);
		expect(created.email).toBe(user.email);
		expect(created.phone).toBe(user.e164Phone);

		const fetched = await repo.getByEmail(user.email);
		expect(fetched?.id).toBe(created.id);
		expect(fetched?.email).toBe(user.email);
	});

	it("updateStatusIfCurrent succeeds when current status matches", async () => {
		const repo = createUserRepository({ db: db.db });
		const user = createTestUser();

		const created = await repo.create({ ...user, status: "pre_payment" });

		const result = await repo.updateStatusIfCurrent({
			id: created.id,
			newStatus: "payment_link_sending",
			expectedCurrentStatuses: ["pre_payment", "payment_link_sent"],
		});

		expect(result).toEqual({ outcome: "updated" });
		const fetched = await repo.getById(created.id);
		expect(fetched?.status).toBe("payment_link_sending");
	});

	it("updateStatusIfCurrent returns not_updated when status does not match", async () => {
		const repo = createUserRepository({ db: db.db });
		const user = createTestUser();

		const created = await repo.create({ ...user, status: "active" });

		const result = await repo.updateStatusIfCurrent({
			id: created.id,
			newStatus: "payment_link_sending",
			expectedCurrentStatuses: ["pre_payment", "payment_link_sent"],
		});

		expect(result).toEqual({ outcome: "not_updated" });
		const fetched = await repo.getById(created.id);
		expect(fetched?.status).toBe("active");
	});

	it("updateStatusIfCurrent returns not_updated when user does not exist", async () => {
		const repo = createUserRepository({ db: db.db });

		const result = await repo.updateStatusIfCurrent({
			id: asUserId("00000000-0000-0000-0000-000000000000"),
			newStatus: "payment_link_sending",
			expectedCurrentStatuses: ["pre_payment"],
		});

		expect(result).toEqual({ outcome: "not_updated" });
	});

	it("updates status with update and returns previous plus updated snapshots", async () => {
		const repo = createUserRepository({ db: db.db });
		const user = createTestUser();

		const created = await repo.create({ ...user, status: "pre_payment" });
		const result = await repo.update({
			id: created.id,
			status: "payment_link_sent",
		});

		expect(result).toMatchObject({
			outcome: "updated",
			previous: {
				id: created.id,
				status: "pre_payment",
			},
			updated: {
				id: created.id,
				status: "payment_link_sent",
			},
		});

		const fetched = await repo.getById(created.id);
		expect(fetched?.status).toBe("payment_link_sent");
	});

	it("finds users by phone and credentials", async () => {
		const repo = createUserRepository({ db: db.db });
		const user = createTestUser();

		const created = await repo.create(user);

		const byPhone = await repo.getByPhone(user.phone);
		expect(byPhone?.id).toBe(created.id);

		const credentials = await repo.getCredentialsByEmail(user.email);
		expect(credentials?.id).toBe(created.id);
		expect(credentials?.password).toBe(user.hashedPassword);
	});

	it("consumeTotpWindow enforces single use per 30-second window", async () => {
		const repo = createUserRepository({ db: db.db });
		const user = createTestUser();
		const created = await repo.create(user);

		await repo.setTotp({
			id: created.id,
			encryptedSecret: "enc-secret",
			lastTotpUsedAt: null,
		});

		const windowStart = new Date("2025-01-15T12:00:00.000Z");
		const nextWindowStart = new Date("2025-01-15T12:00:30.000Z");

		const firstConsume = await repo.consumeTotpWindow({
			id: created.id,
			windowStartedAt: windowStart,
		});
		const afterFirst = await repo.getCredentialsById(created.id);
		const secondConsumeSameWindow = await repo.consumeTotpWindow({
			id: created.id,
			windowStartedAt: windowStart,
		});
		const consumeNextWindow = await repo.consumeTotpWindow({
			id: created.id,
			windowStartedAt: nextWindowStart,
		});
		const afterNextWindow = await repo.getCredentialsById(created.id);

		expect(firstConsume).toBe(true);
		expect(afterFirst?.lastTotpUsedAt?.toISOString()).toBe(
			windowStart.toISOString(),
		);
		expect(secondConsumeSameWindow).toBe(false);
		expect(consumeNextWindow).toBe(true);
		expect(afterNextWindow?.lastTotpUsedAt?.toISOString()).toBe(
			nextWindowStart.toISOString(),
		);
	});

	it("gets an external user by composite external identity", async () => {
		const repo = createUserRepository({ db: db.db });
		const externalRef = asExternalRef("shared-ref-1");

		const attioUser = await repo.create(
			createTestExternalUser({
				externalSource: externalServiceIdSchema.parse("attio"),
				externalRef,
			}),
		);
		const hubspotUser = await repo.create(
			createTestExternalUser({
				externalSource: externalServiceIdSchema.parse("hubspot"),
				externalRef,
			}),
		);

		const fetchedAttio = await repo.getByExternalRef(
			externalServiceIdSchema.parse("attio"),
			externalRef,
		);
		const fetchedHubspot = await repo.getByExternalRef(
			externalServiceIdSchema.parse("hubspot"),
			externalRef,
		);

		expect(fetchedAttio?.id).toBe(attioUser.id);
		expect(fetchedHubspot?.id).toBe(hubspotUser.id);
	});

	it("deletes user and returns true", async () => {
		const repo = createUserRepository({ db: db.db });
		const user = createTestUser();

		const created = await repo.create(user);
		const deleted = await repo.delete(created.id);
		expect(deleted).toBe(true);

		const fetched = await repo.getById(created.id);
		expect(fetched).toBeNull();
	});

	it("returns false when deleting nonexistent user", async () => {
		const repo = createUserRepository({ db: db.db });

		const result = await repo.delete(
			asUserId("00000000-0000-0000-0000-000000000000"),
		);
		expect(result).toBe(false);
	});

	it("returns deleted user from deleteByIdReturningUser", async () => {
		const repo = createUserRepository({ db: db.db });
		const user = createTestUser();

		const created = await repo.create(user);
		const deleted = await repo.deleteByIdReturningUser(created.id);

		expect(deleted).not.toBeNull();
		expect(deleted?.email).toBe(user.email);

		const fetched = await repo.getById(created.id);
		expect(fetched).toBeNull();
	});

	it("returns null from deleteByIdReturningUser for nonexistent user", async () => {
		const repo = createUserRepository({ db: db.db });

		const result = await repo.deleteByIdReturningUser(
			asUserId("00000000-0000-0000-0000-000000000000"),
		);
		expect(result).toBeNull();
	});

	it("counts users", async () => {
		const repo = createUserRepository({ db: db.db });

		await repo.create(createTestUser());
		await repo.create(createTestUser());

		const count = await repo.countUsers();
		expect(count).toBe(2);
	});

	it("returns paginated users", async () => {
		const repo = createUserRepository({ db: db.db });

		await repo.create(createTestUser());
		await repo.create(createTestUser());
		await repo.create(createTestUser());

		const result = await repo.listPaginated({ page: 1, limit: 2 });

		expect(result.users).toHaveLength(2);
		expect(result.total).toBe(3);
	});

	it("returns paginated users with search", async () => {
		const repo = createUserRepository({ db: db.db });
		const uniqueTag = crypto.randomUUID().replace(/-/g, "");

		const searchUser = createTestUser();
		searchUser.email =
			`search-unique-xyz-${uniqueTag}@example.com`.toLowerCase() as NormalizedEmail;
		await repo.create(searchUser);
		await repo.create(createTestUser());

		const result = await repo.listPaginated({
			page: 1,
			limit: 10,
			search: "search-unique-xyz",
		});

		expect(result.users).toHaveLength(1);
	});

	it("throws DuplicateUserError on duplicate email", async () => {
		const repo = createUserRepository({ db: db.db });
		const user = createTestUser();

		await repo.create(user);

		const duplicate = createTestUser();
		duplicate.email = user.email;

		await expect(repo.create(duplicate)).rejects.toMatchObject({
			name: "DuplicateUserError",
			conflictField: "email",
		});
	});

	it("throws DuplicateUserError on duplicate phone", async () => {
		const repo = createUserRepository({ db: db.db });
		const user = createTestUser();

		await repo.create(user);

		const duplicate = createTestUser();
		duplicate.phone = user.phone;

		await expect(repo.create(duplicate)).rejects.toMatchObject({
			name: "DuplicateUserError",
			conflictField: "phone",
		});
	});

	it("updates lastExternalVerificationAt on an external user", async () => {
		const repo = createUserRepository({ db: db.db });
		const source = externalServiceIdSchema.parse("attio");
		const ref = asExternalRef(`ref-${crypto.randomUUID()}`);

		const created = await repo.create(
			createTestExternalUser({ externalSource: source, externalRef: ref }),
		);

		const originalVerificationAt =
			created.kind === "external" ? created.lastExternalVerificationAt : null;

		const newVerificationAt = new Date("2026-02-18T00:37:50.577Z");
		const result = await repo.update({
			id: created.id,
			lastExternalVerificationAt: newVerificationAt,
		});

		expect(result).toMatchObject({
			outcome: "updated",
			updated: { id: created.id },
		});

		if (result.outcome !== "updated") {
			throw new Error("expected updated");
		}

		expect(result.updated.kind).toBe("external");
		if (result.updated.kind === "external") {
			expect(result.updated.lastExternalVerificationAt).not.toEqual(
				originalVerificationAt,
			);
			expect(result.updated.lastExternalVerificationAt).toBeInstanceOf(Date);
		}
	});

	it("updates multiple fields including lastExternalVerificationAt", async () => {
		const repo = createUserRepository({ db: db.db });
		const source = externalServiceIdSchema.parse("attio");
		const ref = asExternalRef(`ref-${crypto.randomUUID()}`);

		const created = await repo.create(
			createTestExternalUser({ externalSource: source, externalRef: ref }),
		);

		const newName = toUserName("Updated Name");
		const newVerificationAt = new Date("2026-03-01T12:00:00.000Z");
		const result = await repo.update({
			id: created.id,
			name: newName,
			lastExternalVerificationAt: newVerificationAt,
		});

		expect(result).toMatchObject({
			outcome: "updated",
			previous: { id: created.id, name: created.name },
			updated: { id: created.id, name: newName },
		});

		if (result.outcome !== "updated" || result.updated.kind !== "external") {
			throw new Error("expected updated external user");
		}
		expect(result.updated.lastExternalVerificationAt).toBeInstanceOf(Date);
	});

	it("gets multiple users by external refs", async () => {
		const repo = createUserRepository({ db: db.db });
		const source = externalServiceIdSchema.parse("attio");
		const ref1 = asExternalRef(`ref-multi-${crypto.randomUUID()}`);
		const ref2 = asExternalRef(`ref-multi-${crypto.randomUUID()}`);

		await repo.create(
			createTestExternalUser({ externalSource: source, externalRef: ref1 }),
		);
		await repo.create(
			createTestExternalUser({ externalSource: source, externalRef: ref2 }),
		);

		const result = await repo.getUsersByExternalRefs(source, [ref1, ref2]);
		expect(result).toHaveLength(2);
	});

	it("returns empty list from getUsersByExternalRefs when no refs provided", async () => {
		const repo = createUserRepository({ db: db.db });
		const source = externalServiceIdSchema.parse("attio");

		const result = await repo.getUsersByExternalRefs(source, []);
		expect(result).toEqual([]);
	});
});
