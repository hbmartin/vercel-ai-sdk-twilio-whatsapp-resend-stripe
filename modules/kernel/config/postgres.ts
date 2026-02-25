import { z } from "zod";
import { ConfigurationError } from "@/modules/kernel/domain";
import { baseEnvSchema, parseEnv } from "./env-schema";
import {
	type PostgresTransportSecurityConfig,
	resolvePostgresTransportSecurityConfig,
} from "./postgres-transport-security";

const envSchema = baseEnvSchema.extend({
	POSTGRES_URL: z.string().min(1).optional(),
});

let cachedEnv: z.infer<typeof envSchema> | null = null;

let cachedPostgresConfig: PostgresTransportSecurityConfig | null = null;

function getEnv(): z.infer<typeof envSchema> {
	if (!cachedEnv) {
		cachedEnv = parseEnv(envSchema);
	}
	return cachedEnv;
}

export function getPostgresUrl(): string {
	return getPostgresConnectionConfig().url;
}

export function getPostgresConnectionConfig(): PostgresTransportSecurityConfig {
	if (cachedPostgresConfig) {
		return cachedPostgresConfig;
	}

	const postgresUrl = getEnv().POSTGRES_URL;

	if (!postgresUrl) {
		throw new ConfigurationError(
			"Missing required database configuration: POSTGRES_URL. " +
				"Set this environment variable or check your setup.",
			{ missingEnvVars: ["POSTGRES_URL"] },
		);
	}

	cachedPostgresConfig = resolvePostgresTransportSecurityConfig(postgresUrl);
	return cachedPostgresConfig;
}
