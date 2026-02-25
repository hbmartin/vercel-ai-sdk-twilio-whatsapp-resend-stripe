import {
	browserTelemetryEnabled,
	browserTelemetrySampleRate,
	type TelemetryEnvironment,
	vercelProjectProductionUrl,
} from "@/modules/kernel/config/environment";

export type Environment = TelemetryEnvironment;

export interface BrowserTelemetryConfig {
	serviceName: string;
	otlpEndpoint: string;
	sampleRate: number;
	propagateTraceHeaderCorsUrls: readonly RegExp[];
	enabled: boolean;
	useConsoleExporter: boolean;
}

const LOCALHOST_PATTERN = /^https?:\/\/localhost/;
const VERCEL_APP_PATTERN = /^https?:\/\/.*\.vercel\.app/;

function deriveProductionUrlPattern(): RegExp | null {
	if (!vercelProjectProductionUrl) {
		return null;
	}
	const escaped = vercelProjectProductionUrl.replace(
		/[.*+?^${}()|[\]\\]/g,
		"\\$&",
	);
	return new RegExp(`^https?://${escaped}(?::\\d+)?(?:[/?#]|$)`);
}

function buildCorsPatterns(): readonly RegExp[] {
	const patterns: RegExp[] = [LOCALHOST_PATTERN, VERCEL_APP_PATTERN];
	const productionPattern = deriveProductionUrlPattern();
	if (productionPattern) {
		patterns.push(productionPattern);
	}
	return patterns;
}

const BASE_CONFIG = {
	serviceName: "ai-chatbot-browser",
	propagateTraceHeaderCorsUrls: buildCorsPatterns(),
} as const;

const PRODUCTION_CONFIG: BrowserTelemetryConfig = {
	...BASE_CONFIG,
	otlpEndpoint: "", // otel.vercel.sh does not support CORS for browser requests
	sampleRate: 0.1,
	enabled: true,
	useConsoleExporter: false,
};

const DEVELOPMENT_CONFIG: BrowserTelemetryConfig = {
	...BASE_CONFIG,
	otlpEndpoint: "", // otel.vercel.sh does not support CORS for browser requests
	sampleRate: 1.0,
	enabled: true,
	useConsoleExporter: true,
};

const TEST_CONFIG: BrowserTelemetryConfig = {
	...BASE_CONFIG,
	otlpEndpoint: "",
	sampleRate: 0,
	enabled: false,
	useConsoleExporter: false,
};

const CONFIG_BY_ENVIRONMENT: Record<Environment, BrowserTelemetryConfig> = {
	production: PRODUCTION_CONFIG,
	development: DEVELOPMENT_CONFIG,
	test: TEST_CONFIG,
};

export function createBrowserTelemetryConfig(
	environment: Environment,
): BrowserTelemetryConfig {
	const baseConfig = CONFIG_BY_ENVIRONMENT[environment];

	return {
		...baseConfig,
		enabled: browserTelemetryEnabled ?? baseConfig.enabled,
		sampleRate: browserTelemetrySampleRate ?? baseConfig.sampleRate,
	};
}
