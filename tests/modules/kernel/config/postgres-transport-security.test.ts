import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/kernel/config/postgres-transport-security", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		delete process.env["NODE_ENV"];
	});

	it("returns ssl undefined when no sslmode param is present", async () => {
		const { resolvePostgresTransportSecurityConfig } = await import(
			"@/modules/kernel/config/postgres-transport-security"
		);

		const config = resolvePostgresTransportSecurityConfig(
			"postgres://user:pass@host/db",
		);

		expect(config.ssl).toBeUndefined();
	});

	it('returns "require" for sslmode=require', async () => {
		const { resolvePostgresTransportSecurityConfig } = await import(
			"@/modules/kernel/config/postgres-transport-security"
		);

		const config = resolvePostgresTransportSecurityConfig(
			"postgres://user:pass@host/db?sslmode=require",
		);

		expect(config.ssl).toBe("require");
	});

	it("returns rejectUnauthorized with no-op checkServerIdentity for sslmode=verify-ca", async () => {
		const { resolvePostgresTransportSecurityConfig } = await import(
			"@/modules/kernel/config/postgres-transport-security"
		);

		const config = resolvePostgresTransportSecurityConfig(
			"postgres://user:pass@host/db?sslmode=verify-ca",
		);

		expect(config.ssl).toMatchObject({ rejectUnauthorized: true });
		expect(config.ssl).toHaveProperty("checkServerIdentity");
		const ssl = config.ssl as {
			rejectUnauthorized: true;
			checkServerIdentity: () => undefined;
		};
		expect(ssl.checkServerIdentity()).toBeUndefined();
	});

	it("returns rejectUnauthorized without checkServerIdentity for sslmode=verify-full", async () => {
		const { resolvePostgresTransportSecurityConfig } = await import(
			"@/modules/kernel/config/postgres-transport-security"
		);

		const config = resolvePostgresTransportSecurityConfig(
			"postgres://user:pass@host/db?sslmode=verify-full",
		);

		expect(config.ssl).toEqual({ rejectUnauthorized: true });
		expect(config.ssl).not.toHaveProperty("checkServerIdentity");
	});

	it("verify-ca and verify-full produce distinct ssl options", async () => {
		const { resolvePostgresTransportSecurityConfig } = await import(
			"@/modules/kernel/config/postgres-transport-security"
		);

		const verifyCa = resolvePostgresTransportSecurityConfig(
			"postgres://user:pass@host/db?sslmode=verify-ca",
		);
		const verifyFull = resolvePostgresTransportSecurityConfig(
			"postgres://user:pass@host/db?sslmode=verify-full",
		);

		expect(verifyCa.ssl).not.toEqual(verifyFull.ssl);
	});

	it("throws for unsupported sslmode values", async () => {
		const { resolvePostgresTransportSecurityConfig } = await import(
			"@/modules/kernel/config/postgres-transport-security"
		);

		expect(() =>
			resolvePostgresTransportSecurityConfig(
				"postgres://user:pass@host/db?sslmode=disable",
			),
		).toThrow("POSTGRES_URL sslmode must be one of");
	});

	it("throws for invalid postgres URL", async () => {
		const { resolvePostgresTransportSecurityConfig } = await import(
			"@/modules/kernel/config/postgres-transport-security"
		);

		expect(() => resolvePostgresTransportSecurityConfig("not-a-url")).toThrow(
			"Invalid POSTGRES_URL",
		);
	});

	it("throws for non-postgres protocol", async () => {
		const { resolvePostgresTransportSecurityConfig } = await import(
			"@/modules/kernel/config/postgres-transport-security"
		);

		expect(() =>
			resolvePostgresTransportSecurityConfig("https://example.com/db"),
		).toThrow("POSTGRES_URL must use postgres:// or postgresql://");
	});

	it("accepts postgresql:// protocol", async () => {
		const { resolvePostgresTransportSecurityConfig } = await import(
			"@/modules/kernel/config/postgres-transport-security"
		);

		const config = resolvePostgresTransportSecurityConfig(
			"postgresql://user:pass@host/db?sslmode=require",
		);

		expect(config.ssl).toBe("require");
	});

	it("throws in production when sslmode is missing", async () => {
		process.env["NODE_ENV"] = "production";

		const { resolvePostgresTransportSecurityConfig } = await import(
			"@/modules/kernel/config/postgres-transport-security"
		);

		expect(() =>
			resolvePostgresTransportSecurityConfig("postgres://user:pass@host/db"),
		).toThrow(
			"POSTGRES_URL must include sslmode=require, sslmode=verify-ca, or sslmode=verify-full in production",
		);
	});

	it("is case-insensitive for sslmode value", async () => {
		const { resolvePostgresTransportSecurityConfig } = await import(
			"@/modules/kernel/config/postgres-transport-security"
		);

		const config = resolvePostgresTransportSecurityConfig(
			"postgres://user:pass@host/db?sslmode=VERIFY-CA",
		);

		expect(config.ssl).toHaveProperty("checkServerIdentity");
	});
});
