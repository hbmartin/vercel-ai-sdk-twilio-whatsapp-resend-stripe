import { Blob as NodeBlob } from "node:buffer";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/modules/kernel/infrastructure/db/schema";

interface TableNameRow {
	table_name: string;
}

export interface PgliteTestDatabase {
	client: PGlite;
	db: PgliteDatabase<typeof schema>;
	truncate: () => Promise<void>;
	reset: () => Promise<void>;
	close: () => Promise<void>;
}

async function ensureNodeBlob(): Promise<void> {
	if (
		!globalThis.Blob ||
		typeof globalThis.Blob.prototype.arrayBuffer !== "function"
	) {
		globalThis.Blob = NodeBlob as typeof globalThis.Blob;
	}
}

async function truncateAllPublicTables(client: PGlite): Promise<void> {
	const tables = await client.query<TableNameRow>(`
		SELECT table_name
		FROM information_schema.tables
		WHERE table_schema = 'public'
			AND table_type = 'BASE TABLE'
			AND table_name <> '__drizzle_migrations';
	`);

	if (tables.rows.length === 0) {
		return;
	}

	const quotedTableNames = tables.rows
		.map(({ table_name }) => `"${table_name}"`)
		.join(", ");

	await client.exec(
		`TRUNCATE TABLE ${quotedTableNames} RESTART IDENTITY CASCADE;`,
	);
}

async function applyCachedSchemaSql(client: PGlite): Promise<boolean> {
	const schemaCachePath = process.env["PGLITE_SCHEMA_CACHE_PATH"];

	if (!schemaCachePath) {
		return false;
	}

	try {
		const schemaSql = await readFile(schemaCachePath, "utf8");
		if (!schemaSql.trim()) {
			return false;
		}

		await client.exec(schemaSql);

		return true;
	} catch {
		return false;
	}
}

export async function createPgliteTestDatabase(): Promise<PgliteTestDatabase> {
	await ensureNodeBlob();

	const client = new PGlite({
		extensions: {
			pgcrypto,
		},
	});
	const db = drizzle(client, { schema });

	const schemaLoadedFromCache = await applyCachedSchemaSql(client);
	if (!schemaLoadedFromCache) {
		await migrate(db, {
			migrationsFolder: "./modules/kernel/infrastructure/db/migrations",
		});
	}

	const truncate = (): Promise<void> => truncateAllPublicTables(client);

	return {
		client,
		db,
		truncate,
		reset: truncate,
		close: () => client.close(),
	};
}
