import { trace } from "@opentelemetry/api";
import { describe, expect, it } from "vitest";
import { createAiTelemetrySettings } from "@/modules/ai/infrastructure/telemetry/ai-telemetry-settings";

describe("modules/ai/infrastructure/telemetry/ai-telemetry-settings", () => {
	it("builds full-capture telemetry settings by default", () => {
		const telemetry = createAiTelemetrySettings({
			functionId: "generate-whatsapp-response",
		});

		expect(telemetry).toEqual({
			isEnabled: true,
			recordInputs: true,
			recordOutputs: true,
			functionId: "generate-whatsapp-response",
		});
	});

	it("keeps primitives and drops undefined and non-primitive values", () => {
		const telemetry = createAiTelemetrySettings({
			functionId: "generate-whatsapp-response",
			metadata: {
				validString: "whatsapp",
				validNumber: 12,
				validBoolean: true,
				invalidObject: { nested: "value" },
				invalidArray: ["a", "b"],
				invalidInfinity: Number.POSITIVE_INFINITY,
				undefinedValue: undefined,
			},
		});

		expect(telemetry.metadata).toEqual({
			validString: "whatsapp",
			validNumber: 12,
			validBoolean: true,
		});
	});

	it("returns no metadata when all values are filtered out", () => {
		const telemetry = createAiTelemetrySettings({
			functionId: "generate-whatsapp-response",
			metadata: {
				undefinedValue: undefined,
				invalidObject: { nested: "value" },
			},
		});

		expect(telemetry.metadata).toBeUndefined();
	});

	it("passes through tracer", () => {
		const tracer = trace.getTracer("test-telemetry");
		const telemetry = createAiTelemetrySettings({
			functionId: "generate-whatsapp-response",
			tracer,
		});

		expect(telemetry.tracer).toBe(tracer);
		expect(telemetry.recordInputs).toBe(true);
		expect(telemetry.recordOutputs).toBe(true);
	});
});
