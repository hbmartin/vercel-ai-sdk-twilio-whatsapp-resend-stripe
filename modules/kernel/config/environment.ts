import { z } from "zod";

const TelemetryEnvironmentSchema = z.enum([
	"production",
	"development",
	"test",
]);

export type TelemetryEnvironment = z.infer<typeof TelemetryEnvironmentSchema>;

const EnvironmentSchema = z.object({
	NODE_ENV: z.string().optional(),
	VERCEL_ENV: z.string().optional(),
	VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
	PLAYWRIGHT_TEST_BASE_URL: z.string().optional(),
	PLAYWRIGHT: z.string().optional(),
	CI_PLAYWRIGHT: z.string().optional(),
	NEXT_PUBLIC_OTEL_ENABLED: z.string().optional(),
	NEXT_PUBLIC_OTEL_SAMPLE_RATE: z.string().optional(),
});

const rawEnvironment = {
	NODE_ENV: process.env.NODE_ENV,
	VERCEL_ENV: process.env["VERCEL_ENV"],
	VERCEL_PROJECT_PRODUCTION_URL: process.env["VERCEL_PROJECT_PRODUCTION_URL"],
	PLAYWRIGHT_TEST_BASE_URL: process.env["PLAYWRIGHT_TEST_BASE_URL"],
	PLAYWRIGHT: process.env["PLAYWRIGHT"],
	CI_PLAYWRIGHT: process.env["CI_PLAYWRIGHT"],
	NEXT_PUBLIC_OTEL_ENABLED: process.env["NEXT_PUBLIC_OTEL_ENABLED"],
	NEXT_PUBLIC_OTEL_SAMPLE_RATE: process.env["NEXT_PUBLIC_OTEL_SAMPLE_RATE"],
};

const environment = EnvironmentSchema.parse(rawEnvironment);

const optionalBooleanSchema = z
	.string()
	.optional()
	.transform((value) => (value === undefined ? undefined : value === "true"));

const optionalSampleRateSchema = z
	.string()
	.optional()
	.transform((value) => {
		if (value === undefined) {
			return;
		}
		const parsed = Number.parseFloat(value);
		if (!Number.isFinite(parsed)) {
			return;
		}
		return Math.max(0, Math.min(1, parsed));
	});

export function getTelemetryEnvironment(): TelemetryEnvironment {
	const result = TelemetryEnvironmentSchema.safeParse(environment.NODE_ENV);
	return result.success ? result.data : "development";
}

export const nodeEnv = environment.NODE_ENV;
export const vercelEnv = environment.VERCEL_ENV;
export const vercelProjectProductionUrl =
	environment.VERCEL_PROJECT_PRODUCTION_URL;

export const isProductionEnvironment = nodeEnv === "production";
export const isDevelopmentEnvironment = nodeEnv === "development";
export const isTestEnvironment = Boolean(
	environment.PLAYWRIGHT_TEST_BASE_URL ||
		environment.PLAYWRIGHT ||
		environment.CI_PLAYWRIGHT,
);

export const browserTelemetryEnabled = optionalBooleanSchema.parse(
	environment.NEXT_PUBLIC_OTEL_ENABLED,
);

export const browserTelemetrySampleRate = optionalSampleRateSchema.parse(
	environment.NEXT_PUBLIC_OTEL_SAMPLE_RATE,
);
