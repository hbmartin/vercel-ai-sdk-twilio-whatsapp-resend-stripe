import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { getPostgresConnectionConfig } from "@/modules/kernel/config/postgres";
import { createClientLogger } from "@/modules/kernel/observability/client-logger";

const migrateLogger = createClientLogger("db.migrate");

config({
	path: ".env.local",
});

const runMigrate = async () => {
	const postgresConfig = getPostgresConnectionConfig();

	const connection = postgres(postgresConfig.url, {
		max: 1,
		...(postgresConfig.ssl ? { ssl: postgresConfig.ssl } : {}),
	});
	const db = drizzle(connection);

	migrateLogger.info({ event: "db.migrate.started" });

	const start = Date.now();
	await migrate(db, {
		migrationsFolder: "./modules/kernel/infrastructure/db/migrations",
	});
	const end = Date.now();

	migrateLogger.info({
		event: "db.migrate.completed",
		durationMs: end - start,
	});
	process.exit(0);
};

runMigrate().catch((err) => {
	migrateLogger.error({
		event: "db.migrate.failed",
		error: err instanceof Error ? err.message : String(err),
		exception: err,
	});
	process.exit(1);
});
