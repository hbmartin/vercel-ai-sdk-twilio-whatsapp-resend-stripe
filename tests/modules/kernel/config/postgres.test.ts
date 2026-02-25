import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/kernel/config/postgres", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		delete process.env["NODE_ENV"];
		delete process.env["POSTGRES_URL"];
	});

	it("returns POSTGRES_URL from env", async () => {
		process.env["POSTGRES_URL"] = "postgres://test:pass@localhost/db";

		const { getPostgresUrl } = await import("@/modules/kernel/config/postgres");
		const url = getPostgresUrl();

		expect(url).toBe("postgres://test:pass@localhost/db");
	});

	it("returns cached URL on subsequent calls", async () => {
		process.env["POSTGRES_URL"] = "postgres://cached@localhost/db";

		const { getPostgresUrl } = await import("@/modules/kernel/config/postgres");
		const url1 = getPostgresUrl();
		const url2 = getPostgresUrl();

		expect(url1).toBe(url2);
	});

	it("throws when POSTGRES_URL is not set", async () => {
		delete process.env["POSTGRES_URL"];

		const { getPostgresUrl } = await import("@/modules/kernel/config/postgres");

		expect(() => getPostgresUrl()).toThrow(
			"Missing required database configuration",
		);
	});

	it("returns postgres client TLS config when sslmode=require is present", async () => {
		process.env["POSTGRES_URL"] =
			"postgres://test:pass@localhost/db?sslmode=require";

		const { getPostgresConnectionConfig } = await import(
			"@/modules/kernel/config/postgres"
		);

		expect(getPostgresConnectionConfig()).toEqual({
			url: "postgres://test:pass@localhost/db?sslmode=require",
			ssl: "require",
		});
	});

	it("throws in production when POSTGRES_URL omits sslmode", async () => {
		process.env["NODE_ENV"] = "production";
		process.env["POSTGRES_URL"] = "postgres://test:pass@localhost/db";

		const { getPostgresUrl } = await import("@/modules/kernel/config/postgres");

		expect(() => getPostgresUrl()).toThrow(
			"POSTGRES_URL must include sslmode=require, sslmode=verify-ca, or sslmode=verify-full in production.",
		);
	});

	it("throws when POSTGRES_URL uses unsupported sslmode", async () => {
		process.env["POSTGRES_URL"] =
			"postgres://test:pass@localhost/db?sslmode=disable";

		const { getPostgresConnectionConfig } = await import(
			"@/modules/kernel/config/postgres"
		);

		expect(() => getPostgresConnectionConfig()).toThrow(
			"POSTGRES_URL sslmode must be one of require, verify-ca, or verify-full.",
		);
	});
});
