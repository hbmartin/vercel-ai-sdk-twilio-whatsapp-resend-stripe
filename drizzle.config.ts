import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";
import { getPostgresUrl } from "./modules/kernel/config/postgres";

config({
	path: ".env.local",
});

const postgresUrl = getPostgresUrl();

export default defineConfig({
	schema: "./modules/kernel/infrastructure/db/schema.ts",
	out: "./modules/kernel/infrastructure/db/migrations",
	dialect: "postgresql",
	dbCredentials: {
		url: postgresUrl,
	},
});
