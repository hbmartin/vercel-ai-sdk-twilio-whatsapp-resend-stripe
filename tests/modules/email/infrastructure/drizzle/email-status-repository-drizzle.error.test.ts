import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Logger } from "@/modules/kernel/observability";

vi.mock("server-only", () => ({}));

interface DbStub {
	insert?: () => unknown;
	select?: () => unknown;
}

let db: DbStub = {};

vi.mock("@/modules/kernel/infrastructure/db/index", () => ({
	get db() {
		return db;
	},
}));

const createTestLogger = (): Logger => ({
	debug: vi.fn(),
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
});

describe("email status repository error paths", () => {
	beforeEach(() => {
		db = {};
		vi.resetModules();
	});

	it("throws DatabaseError and logs when recordSendAttempt fails", async () => {
		const logger = createTestLogger();
		db = {
			insert: () => {
				throw new Error("insert failed");
			},
		};

		const { createEmailStatusRepositoryDrizzle } = await import(
			"@/modules/email/infrastructure/drizzle/email-status-repository-drizzle"
		);

		const repo = createEmailStatusRepositoryDrizzle({ logger });

		await expect(
			repo.recordSendAttempt({ status: "sent", externalId: "abc-1" }),
		).rejects.toMatchObject({
			name: "DatabaseError",
			code: "database.error",
			operation: "record email send attempt",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "email.status.repository.record_send_attempt_failed",
			}),
		);
	});

	it("warns and skips rows with invalid status in listRecent", async () => {
		const logger = createTestLogger();
		const now = new Date();
		const validRow = {
			id: "aaaa-bbbb",
			externalId: "ext-1",
			status: "sent",
			metadata: null,
			createdAt: now,
			lastUpdatedAt: now,
		};
		const invalidRow = {
			id: "cccc-dddd",
			externalId: "ext-2",
			status: "NOT_A_REAL_STATUS",
			metadata: null,
			createdAt: now,
			lastUpdatedAt: now,
		};
		const rows = [validRow, invalidRow];
		const queryChain = Object.assign(Promise.resolve(rows), {
			from: () => queryChain,
			orderBy: () => queryChain,
			limit: () => queryChain,
		});
		db = { select: () => queryChain };

		const { createEmailStatusRepositoryDrizzle } = await import(
			"@/modules/email/infrastructure/drizzle/email-status-repository-drizzle"
		);

		const repo = createEmailStatusRepositoryDrizzle({ logger });
		const result = await repo.listRecent({ limit: 10 });

		expect(result).toHaveLength(1);
		expect(result[0]?.status).toBe("sent");
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "email.status.repository.invalid_status",
				details: expect.objectContaining({
					rawStatus: "NOT_A_REAL_STATUS",
				}),
			}),
		);
	});

	it("warns when metadata is invalid but still returns the record", async () => {
		const logger = createTestLogger();
		const now = new Date();
		const rowWithBadMetadata = {
			id: "eeee-ffff",
			externalId: "ext-3",
			status: "delivered",
			metadata: "not-an-object",
			createdAt: now,
			lastUpdatedAt: now,
		};
		const queryChain = Object.assign(Promise.resolve([rowWithBadMetadata]), {
			from: () => queryChain,
			orderBy: () => queryChain,
			limit: () => queryChain,
		});
		db = { select: () => queryChain };

		const { createEmailStatusRepositoryDrizzle } = await import(
			"@/modules/email/infrastructure/drizzle/email-status-repository-drizzle"
		);

		const repo = createEmailStatusRepositoryDrizzle({ logger });
		const result = await repo.listRecent({ limit: 10 });

		expect(result).toHaveLength(1);
		expect(result[0]?.status).toBe("delivered");
		expect(result[0]).not.toHaveProperty("metadata");
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "email.status.repository.invalid_metadata",
				details: expect.objectContaining({
					rawStatus: "delivered",
				}),
			}),
		);
	});

	it("throws DatabaseError and logs when upsertStatusByExternalId fails", async () => {
		const logger = createTestLogger();
		db = {
			insert: () => {
				throw new Error("upsert failed");
			},
		};

		const { createEmailStatusRepositoryDrizzle } = await import(
			"@/modules/email/infrastructure/drizzle/email-status-repository-drizzle"
		);

		const repo = createEmailStatusRepositoryDrizzle({ logger });

		await expect(
			repo.upsertStatusByExternalId({
				externalId: "re_999",
				status: "delivered",
				metadata: { eventType: "email.delivered" },
			}),
		).rejects.toMatchObject({
			name: "DatabaseError",
			code: "database.error",
			operation: "upsert email status by external id",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "email.status.repository.upsert_by_external_id_failed",
				error: "upsert failed",
			}),
		);
	});

	it("throws DatabaseError and logs when countByStatus fails", async () => {
		const logger = createTestLogger();
		db = {
			select: () => {
				throw new Error("count failed");
			},
		};

		const { createEmailStatusRepositoryDrizzle } = await import(
			"@/modules/email/infrastructure/drizzle/email-status-repository-drizzle"
		);

		const repo = createEmailStatusRepositoryDrizzle({ logger });

		await expect(
			repo.countByStatus({ since: new Date(0) }),
		).rejects.toMatchObject({
			name: "DatabaseError",
			code: "database.error",
			operation: "count email statuses by status",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "email.status.repository.count_by_status_failed",
				error: "count failed",
			}),
		);
	});

	it("throws DatabaseError and logs when listRecent fails", async () => {
		const logger = createTestLogger();
		db = {
			select: () => {
				throw "query error";
			},
		};

		const { createEmailStatusRepositoryDrizzle } = await import(
			"@/modules/email/infrastructure/drizzle/email-status-repository-drizzle"
		);

		const repo = createEmailStatusRepositoryDrizzle({ logger });

		await expect(repo.listRecent({ limit: 10 })).rejects.toMatchObject({
			name: "DatabaseError",
			operation: "list recent email statuses",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "email.status.repository.list_recent_failed",
				error: "query error",
			}),
		);
	});
});
