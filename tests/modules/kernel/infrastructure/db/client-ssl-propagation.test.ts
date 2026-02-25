import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockPostgres = vi.hoisted(() => vi.fn(() => ({})));
const mockDrizzle = vi.hoisted(() => vi.fn(() => ({})));

vi.mock("postgres", () => ({ default: mockPostgres }));
vi.mock("drizzle-orm/postgres-js", () => ({ drizzle: mockDrizzle }));

describe("db client ssl propagation", () => {
	beforeEach(() => {
		vi.resetModules();
		mockPostgres.mockClear();
		mockDrizzle.mockClear();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("passes ssl option to postgres when config has ssl", async () => {
		vi.doMock("@/modules/kernel/config/postgres", () => ({
			getPostgresConnectionConfig: () => ({
				url: "postgres://user:pass@host/db?sslmode=verify-full",
				ssl: { rejectUnauthorized: true },
			}),
		}));

		await import("@/modules/kernel/infrastructure/db/index");

		expect(mockPostgres).toHaveBeenCalledWith(
			"postgres://user:pass@host/db?sslmode=verify-full",
			expect.objectContaining({ ssl: { rejectUnauthorized: true } }),
		);
	});

	it("omits ssl option from postgres when config has no ssl", async () => {
		vi.doMock("@/modules/kernel/config/postgres", () => ({
			getPostgresConnectionConfig: () => ({
				url: "postgres://user:pass@host/db",
				ssl: undefined,
			}),
		}));

		await import("@/modules/kernel/infrastructure/db/index");

		expect(mockPostgres).toHaveBeenCalledWith(
			"postgres://user:pass@host/db",
			expect.not.objectContaining({ ssl: expect.anything() }),
		);
	});
});
