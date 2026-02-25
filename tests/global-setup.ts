import { writePgliteSchemaCache } from "@/tests/support/pglite-schema-cache";

export default async function globalSetup(): Promise<void> {
	const schemaCachePath = await writePgliteSchemaCache();
	process.env["PGLITE_SCHEMA_CACHE_PATH"] = schemaCachePath;
}
