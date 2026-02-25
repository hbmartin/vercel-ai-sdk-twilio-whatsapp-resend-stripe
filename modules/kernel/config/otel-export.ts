import { z } from "zod";
import { baseEnvSchema, parseEnv } from "./env-schema";

const envSchema = baseEnvSchema.extend({
	OTEL_SECONDARY_EXPORTER_ENDPOINT: z.string().optional(),
	OTEL_SECONDARY_EXPORTER_HEADERS: z.string().optional(),
});

const env = parseEnv(envSchema);

export interface SecondaryOtelExporterConfig {
	endpoint: string;
	headers: Record<string, string>;
}

function parseHeaderPair(
	rawHeaderSegment: string,
): { key: string; value: string } | undefined {
	const separatorIndex = rawHeaderSegment.indexOf("=");
	if (separatorIndex <= 0 || separatorIndex === rawHeaderSegment.length - 1) {
		return;
	}

	const key = rawHeaderSegment.slice(0, separatorIndex).trim();
	const value = rawHeaderSegment.slice(separatorIndex + 1).trim();
	if (key.length === 0 || value.length === 0) {
		return;
	}

	return { key, value };
}

export function parseSecondaryOtelExporterHeaders(
	rawHeaders: string | undefined,
): Record<string, string> {
	if (rawHeaders === undefined) {
		return {};
	}

	const headers: Record<string, string> = {};

	for (const segment of rawHeaders.split(",")) {
		const parsed = parseHeaderPair(segment);
		if (parsed === undefined) {
			continue;
		}
		headers[parsed.key] = parsed.value;
	}

	return headers;
}

export function getSecondaryOtelExporterConfig():
	| SecondaryOtelExporterConfig
	| undefined {
	const endpoint = env.OTEL_SECONDARY_EXPORTER_ENDPOINT?.trim();
	if (!endpoint) {
		return;
	}

	return {
		endpoint,
		headers: parseSecondaryOtelExporterHeaders(
			env.OTEL_SECONDARY_EXPORTER_HEADERS,
		),
	};
}
