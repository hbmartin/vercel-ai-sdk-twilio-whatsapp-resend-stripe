import { isProductionEnvironment } from "@/modules/kernel/config/environment";
import { ConfigurationError } from "@/modules/kernel/domain";

const POSTGRES_PROTOCOLS = new Set(["postgres:", "postgresql:"]);

const SUPPORTED_POSTGRES_SSL_MODES = [
	"require",
	"verify-ca",
	"verify-full",
] as const;

type SupportedPostgresSslMode = (typeof SUPPORTED_POSTGRES_SSL_MODES)[number];

export type PostgresClientSslOption =
	| "require"
	| { rejectUnauthorized: true; checkServerIdentity?: () => undefined };

export interface PostgresTransportSecurityConfig {
	url: string;
	ssl: PostgresClientSslOption | undefined;
}

function parsePostgresSslMode(
	sslMode: string | null,
): SupportedPostgresSslMode | undefined {
	if (sslMode === null) {
		return undefined;
	}

	switch (sslMode.toLowerCase()) {
		case "require":
			return "require";
		case "verify-ca":
			return "verify-ca";
		case "verify-full":
			return "verify-full";
		default:
			return undefined;
	}
}

function parsePostgresUrl(postgresUrl: string): URL {
	let parsedUrl: URL;
	try {
		parsedUrl = new URL(postgresUrl);
	} catch (error) {
		throw new ConfigurationError(
			"Invalid POSTGRES_URL. Provide a valid postgres:// or postgresql:// URL.",
			{ invalidEnvVar: "POSTGRES_URL", cause: error },
		);
	}

	if (!POSTGRES_PROTOCOLS.has(parsedUrl.protocol)) {
		throw new ConfigurationError(
			"POSTGRES_URL must use postgres:// or postgresql://.",
			{ invalidEnvVar: "POSTGRES_URL" },
		);
	}

	return parsedUrl;
}

function resolvePostgresSslMode(
	parsedPostgresUrl: URL,
): SupportedPostgresSslMode | undefined {
	const rawSslMode = parsedPostgresUrl.searchParams.get("sslmode");
	const sslMode = parsePostgresSslMode(rawSslMode);

	if (rawSslMode !== null && sslMode === undefined) {
		throw new ConfigurationError(
			"POSTGRES_URL sslmode must be one of require, verify-ca, or verify-full.",
			{ invalidEnvVar: "POSTGRES_URL", sslmode: rawSslMode },
		);
	}

	if (isProductionEnvironment && sslMode === undefined) {
		throw new ConfigurationError(
			"POSTGRES_URL must include sslmode=require, sslmode=verify-ca, or sslmode=verify-full in production.",
			{ invalidEnvVar: "POSTGRES_URL" },
		);
	}

	return sslMode;
}

function toPostgresClientSslOption(
	sslMode: SupportedPostgresSslMode,
): PostgresClientSslOption {
	const sslOptions: Record<SupportedPostgresSslMode, PostgresClientSslOption> =
		{
			require: "require",
			"verify-ca": {
				rejectUnauthorized: true,
				checkServerIdentity: () => undefined,
			},
			"verify-full": { rejectUnauthorized: true },
		};

	return sslOptions[sslMode];
}

export function resolvePostgresTransportSecurityConfig(
	postgresUrl: string,
): PostgresTransportSecurityConfig {
	const parsedPostgresUrl = parsePostgresUrl(postgresUrl);
	const sslMode = resolvePostgresSslMode(parsedPostgresUrl);

	return {
		url: postgresUrl,
		ssl: sslMode ? toPostgresClientSslOption(sslMode) : undefined,
	};
}
