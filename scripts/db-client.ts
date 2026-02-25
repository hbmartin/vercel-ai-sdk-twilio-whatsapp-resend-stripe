/**
 * Database client for standalone scripts (no server-only guard).
 * Use this in scripts that run outside of Next.js context (e.g., migration scripts).
 * For Next.js server components and API routes, use the default export from
 * @/modules/kernel/infrastructure/db
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { ConfigurationError } from "@/modules/kernel/domain/errors";

const POSTGRES_URL_REGEX = /^POSTGRES_URL=(.+)$/m;

function getPostgresUrl(): string {
	if (process.env["POSTGRES_URL"]) {
		return process.env["POSTGRES_URL"];
	}

	try {
		const envPath = resolve(process.cwd(), ".env.local");
		const envContent = readFileSync(envPath, "utf-8");
		const match = envContent.match(POSTGRES_URL_REGEX);
		if (match?.[1]) {
			const value = match[1].trim();
			// Strip surrounding quotes if present
			if (
				(value.startsWith('"') && value.endsWith('"')) ||
				(value.startsWith("'") && value.endsWith("'"))
			) {
				return value.slice(1, -1);
			}
			return value;
		}
	} catch {
		// .env.local doesn't exist or can't be read
	}

	throw new ConfigurationError(
		"POSTGRES_URL not found. Set it as an environment variable or in .env.local",
	);
}

const client = postgres(getPostgresUrl());
export const db = drizzle(client);
