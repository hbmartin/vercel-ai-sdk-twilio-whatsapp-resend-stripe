import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/kernel/config/postgres", () => ({
	getPostgresUrl: () => "postgres://localhost:5432/test",
}));

describe("drizzle config", () => {
	it("exports postgres drizzle-kit settings", async () => {
		const { default: config } = await import("../drizzle.config");

		expect(config.dialect).toBe("postgresql");
		expect(config.schema).toBe("./modules/kernel/infrastructure/db/schema.ts");
		expect(config.out).toBe("./modules/kernel/infrastructure/db/migrations");
		expect(config.dbCredentials.url).toBe("postgres://localhost:5432/test");
	});
});
