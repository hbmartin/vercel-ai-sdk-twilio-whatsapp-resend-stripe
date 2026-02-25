import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const SCHEMA_CACHE_FILENAME = "pglite-schema.sql";
const MIGRATIONS_DIR = "modules/kernel/infrastructure/db/migrations";
const CACHE_DIR = path.join(os.tmpdir(), "vitest-cache");

function getRepositoryRoot(): string {
	return path.resolve(import.meta.dirname, "../..");
}

function getMigrationsDirectoryPath(): string {
	return path.join(getRepositoryRoot(), MIGRATIONS_DIR);
}

function getSchemaCachePath(): string {
	return path.join(CACHE_DIR, SCHEMA_CACHE_FILENAME);
}

async function getMigrationFilePaths(): Promise<string[]> {
	const migrationsDirectoryPath = getMigrationsDirectoryPath();
	const files = await readdir(migrationsDirectoryPath);

	return files
		.filter((fileName) => fileName.endsWith(".sql"))
		.sort((a, b) => a.localeCompare(b))
		.map((fileName) => path.join(migrationsDirectoryPath, fileName));
}

async function buildSchemaSqlFromMigrations(): Promise<string> {
	const migrationFilePaths = await getMigrationFilePaths();
	const migrationSqlChunks = await Promise.all(
		migrationFilePaths.map(async (filePath) => readFile(filePath, "utf8")),
	);

	return migrationSqlChunks.join("\n\n");
}

export async function writePgliteSchemaCache(): Promise<string> {
	const schemaCachePath = getSchemaCachePath();
	const schemaSql = await buildSchemaSqlFromMigrations();

	await mkdir(CACHE_DIR, { recursive: true });
	await writeFile(schemaCachePath, schemaSql, "utf8");

	return schemaCachePath;
}

export function getPgliteSchemaCachePath(): string {
	return getSchemaCachePath();
}
