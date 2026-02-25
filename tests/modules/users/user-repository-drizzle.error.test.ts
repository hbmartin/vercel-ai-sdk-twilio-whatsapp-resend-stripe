import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Logger } from "@/modules/kernel/observability";

vi.mock("server-only", () => ({}));

interface DbStub {
	select?: () => unknown;
	insert?: () => unknown;
	update?: () => unknown;
	delete?: () => unknown;
	execute?: () => unknown;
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

describe("createUserRepository error paths", () => {
	beforeAll(async () => {
		await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);
	});

	beforeEach(() => {
		db = {};
		vi.resetModules();
	});

	it("throws DatabaseError and logs when create fails", async () => {
		const logger = createTestLogger();

		db = {
			insert: () => {
				throw new Error("insert failed");
			},
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger });

		await expect(
			repo.create({
				kind: "internal",
				status: "active",
				name: "Test",
				email: "test@example.com" as any,
				phone: "+15551234567" as any,
				hashedPassword: "hashed",
			}),
		).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "users.repository.create_failed",
			}),
		);
	});

	it("throws DatabaseError when create returns no row", async () => {
		db = {
			insert: () => ({
				values: () => ({
					returning: () => [],
				}),
			}),
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger: createTestLogger() });

		await expect(
			repo.create({
				kind: "internal",
				name: "Test",
				email: "test@example.com" as any,
				phone: "+15551234567" as any,
				hashedPassword: "hashed",
			}),
		).rejects.toMatchObject({
			name: "DatabaseError",
		});
	});

	it("throws DuplicateUserError with email conflictField on email constraint violation", async () => {
		const error = Object.assign(new Error("duplicate"), {
			code: "23505",
			constraint: "User_email_unique",
		});

		db = {
			insert: () => ({
				values: () => ({
					returning: () => {
						throw error;
					},
				}),
			}),
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger: createTestLogger() });

		await expect(
			repo.create({
				kind: "internal",
				name: "Test",
				email: "test@example.com" as any,
				phone: "+15551234567" as any,
				hashedPassword: "hashed",
			}),
		).rejects.toMatchObject({
			name: "DuplicateUserError",
			conflictField: "email",
		});
	});

	it("throws DuplicateUserError with phone conflictField on phone constraint violation", async () => {
		const error = Object.assign(new Error("duplicate"), {
			code: "23505",
			constraint: "User_phone_unique",
		});

		db = {
			insert: () => ({
				values: () => ({
					returning: () => {
						throw error;
					},
				}),
			}),
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger: createTestLogger() });

		await expect(
			repo.create({
				kind: "internal",
				name: "Test",
				email: "test@example.com" as any,
				phone: "+15551234567" as any,
				hashedPassword: "hashed",
			}),
		).rejects.toMatchObject({
			name: "DuplicateUserError",
			conflictField: "phone",
		});
	});

	it("throws DuplicateUserError with external_identity conflictField", async () => {
		const error = Object.assign(new Error("duplicate"), {
			code: "23505",
			constraint: "User_external_identity_unique",
		});

		db = {
			insert: () => ({
				values: () => ({
					returning: () => {
						throw error;
					},
				}),
			}),
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger: createTestLogger() });

		await expect(
			repo.create({
				kind: "internal",
				name: "Test",
				email: "test@example.com" as any,
				phone: "+15551234567" as any,
				hashedPassword: "hashed",
			}),
		).rejects.toMatchObject({
			name: "DuplicateUserError",
			conflictField: "external_identity",
		});
	});

	it("throws DuplicateUserError with unknown conflictField on unknown constraint", async () => {
		const error = Object.assign(new Error("duplicate"), {
			code: "23505",
			constraint: "some_other_constraint",
		});

		db = {
			insert: () => ({
				values: () => ({
					returning: () => {
						throw error;
					},
				}),
			}),
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger: createTestLogger() });

		await expect(
			repo.create({
				kind: "internal",
				name: "Test",
				email: "test@example.com" as any,
				phone: "+15551234567" as any,
				hashedPassword: "hashed",
			}),
		).rejects.toMatchObject({
			name: "DuplicateUserError",
			conflictField: "unknown",
		});
	});

	it("falls back to detail field for email when constraint name is unknown", async () => {
		const error = Object.assign(new Error("dup"), {
			code: "23505",
			constraint: "unknown_xyz",
			detail: "Key (email)=(x@y.com) already exists.",
		});

		db = {
			insert: () => ({
				values: () => ({
					returning: () => {
						throw error;
					},
				}),
			}),
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger: createTestLogger() });

		await expect(
			repo.create({
				kind: "internal",
				name: "Test",
				email: "test@example.com" as any,
				phone: "+15551234567" as any,
				hashedPassword: "hashed",
			}),
		).rejects.toMatchObject({
			name: "DuplicateUserError",
			conflictField: "email",
		});
	});

	it("falls back to detail field for phone when constraint name is missing", async () => {
		const error = Object.assign(new Error("dup"), {
			code: "23505",
			detail: "Key (phone)=(+15551234567) already exists.",
		});

		db = {
			insert: () => ({
				values: () => ({
					returning: () => {
						throw error;
					},
				}),
			}),
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger: createTestLogger() });

		await expect(
			repo.create({
				kind: "internal",
				name: "Test",
				email: "test@example.com" as any,
				phone: "+15551234567" as any,
				hashedPassword: "hashed",
			}),
		).rejects.toMatchObject({
			name: "DuplicateUserError",
			conflictField: "phone",
		});
	});

	it("falls back to detail field for external_source", async () => {
		const error = Object.assign(new Error("dup"), {
			code: "23505",
			constraint: "unknown",
			detail: "Key (external_source)=(shopify) already exists.",
		});

		db = {
			insert: () => ({
				values: () => ({
					returning: () => {
						throw error;
					},
				}),
			}),
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger: createTestLogger() });

		await expect(
			repo.create({
				kind: "internal",
				name: "Test",
				email: "test@example.com" as any,
				phone: "+15551234567" as any,
				hashedPassword: "hashed",
			}),
		).rejects.toMatchObject({
			name: "DuplicateUserError",
			conflictField: "external_identity",
		});
	});

	it("returns unknown when neither constraint name nor detail can be resolved", async () => {
		const error = Object.assign(new Error("dup"), {
			code: "23505",
			constraint: "unknown",
			detail: "Key (xyz)=(...) already exists.",
		});

		db = {
			insert: () => ({
				values: () => ({
					returning: () => {
						throw error;
					},
				}),
			}),
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger: createTestLogger() });

		await expect(
			repo.create({
				kind: "internal",
				name: "Test",
				email: "test@example.com" as any,
				phone: "+15551234567" as any,
				hashedPassword: "hashed",
			}),
		).rejects.toMatchObject({
			name: "DuplicateUserError",
			conflictField: "unknown",
		});
	});

	it("throws DatabaseError and logs when getById fails", async () => {
		const logger = createTestLogger();

		db = {
			select: () => {
				throw new Error("db error");
			},
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger });

		await expect(repo.getById("user-1" as any)).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "users.repository.get_by_id_failed",
			}),
		);
	});

	it("throws DatabaseError and logs when getByEmail fails", async () => {
		const logger = createTestLogger();

		db = {
			select: () => {
				throw new Error("db error");
			},
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger });

		await expect(
			repo.getByEmail("test@example.com" as any),
		).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "users.repository.get_by_email_failed",
			}),
		);
	});

	it("throws DatabaseError and logs when getByPhone fails", async () => {
		const logger = createTestLogger();

		db = {
			select: () => {
				throw new Error("db error");
			},
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger });

		await expect(repo.getByPhone("+15551234567" as any)).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "users.repository.get_by_phone_failed",
			}),
		);
	});

	it("throws DatabaseError and logs when getByExternalRef fails", async () => {
		const logger = createTestLogger();

		db = {
			select: () => {
				throw new Error("db error");
			},
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger });

		await expect(
			repo.getByExternalRef("attio" as any, "ref-1" as any),
		).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "users.repository.get_by_external_ref_failed",
			}),
		);
	});

	it("throws DatabaseError and logs when getUsersByExternalRefs fails", async () => {
		const logger = createTestLogger();

		db = {
			select: () => {
				throw new Error("db error");
			},
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger });

		await expect(
			repo.getUsersByExternalRefs("attio" as any, ["ref-1" as any]),
		).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "users.repository.get_users_by_external_refs_failed",
			}),
		);
	});

	it("throws DatabaseError and logs when getCredentialsByEmail fails", async () => {
		const logger = createTestLogger();

		db = {
			select: () => {
				throw new Error("db error");
			},
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger });

		await expect(
			repo.getCredentialsByEmail("test@example.com" as any),
		).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "users.repository.get_credentials_by_email_failed",
			}),
		);
	});

	it("throws DatabaseError and logs when consumeTotpWindow fails", async () => {
		const logger = createTestLogger();

		db = {
			update: () => {
				throw new Error("consume failed");
			},
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger });

		await expect(
			repo.consumeTotpWindow({
				id: "user-1" as any,
				windowStartedAt: new Date("2025-01-01T00:00:00.000Z"),
			}),
		).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "users.repository.consume_totp_window_failed",
			}),
		);
	});

	it("throws DatabaseError and logs when update fails", async () => {
		const logger = createTestLogger();

		db = {
			execute: () => {
				throw new Error("update failed");
			},
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger });

		await expect(
			repo.update({ id: "user-1" as any, email: "new@example.com" as any }),
		).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "users.repository.update_failed",
			}),
		);
	});

	it("throws DatabaseError and logs when delete fails", async () => {
		const logger = createTestLogger();

		db = {
			delete: () => {
				throw new Error("delete failed");
			},
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger });

		await expect(repo.delete("user-1" as any)).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "users.repository.delete_failed",
			}),
		);
	});

	it("throws DatabaseError and logs when deleteByIdReturningUser fails", async () => {
		const logger = createTestLogger();

		db = {
			delete: () => {
				throw new Error("delete returning failed");
			},
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger });

		await expect(
			repo.deleteByIdReturningUser("user-1" as any),
		).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "users.repository.delete_returning_failed",
			}),
		);
	});

	it("throws DatabaseError and logs when countUsers fails", async () => {
		const logger = createTestLogger();

		db = {
			select: () => {
				throw new Error("count failed");
			},
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger });

		await expect(repo.countUsers()).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "users.repository.count_users_failed",
			}),
		);
	});

	it("throws DatabaseError when listPaginated fails", async () => {
		const logger = createTestLogger();

		db = {
			select: () => {
				throw new Error("list failed");
			},
		};

		const { createUserRepository } = await import(
			"@/modules/users/infrastructure/drizzle/user-repository-drizzle"
		);

		const repo = createUserRepository({ logger });

		await expect(
			repo.listPaginated({ page: 1, limit: 10 }),
		).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "users.repository.list_paginated_failed",
			}),
		);
	});
});
