import type { Tracer } from "@opentelemetry/api";
import type { TelemetrySettings } from "ai";

type TelemetryPrimitive = boolean | number | string;

export interface AiTelemetrySettingsParams {
	functionId: string;
	metadata?: Record<string, unknown>;
	tracer?: Tracer;
}

function sanitizeMetadata(
	metadata: Record<string, unknown> | undefined,
): Record<string, TelemetryPrimitive> | undefined {
	if (metadata === undefined) {
		return;
	}

	const result: Record<string, TelemetryPrimitive> = {};

	for (const [key, value] of Object.entries(metadata)) {
		if (value === undefined) {
			continue;
		}
		if (typeof value === "string" || typeof value === "boolean") {
			result[key] = value;
		} else if (typeof value === "number" && Number.isFinite(value)) {
			result[key] = value;
		}
	}

	return Object.keys(result).length > 0 ? result : undefined;
}

export function createAiTelemetrySettings(
	params: AiTelemetrySettingsParams,
): TelemetrySettings {
	const metadata = sanitizeMetadata(params.metadata);

	return {
		isEnabled: true,
		recordInputs: true,
		recordOutputs: true,
		functionId: params.functionId,
		...(metadata ? { metadata } : {}),
		...(params.tracer ? { tracer: params.tracer } : {}),
	};
}
