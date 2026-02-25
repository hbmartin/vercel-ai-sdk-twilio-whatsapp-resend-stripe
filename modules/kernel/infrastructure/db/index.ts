import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getPostgresConnectionConfig } from "@/modules/kernel/config/postgres";

const postgresConfig = getPostgresConnectionConfig();
const client = postgres(postgresConfig.url, {
	...(postgresConfig.ssl ? { ssl: postgresConfig.ssl } : {}),
});
export const db = drizzle(client);
