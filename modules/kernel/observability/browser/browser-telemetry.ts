import { ZoneContextManager } from "@opentelemetry/context-zone";
import {
	CompositePropagator,
	W3CBaggagePropagator,
	W3CTraceContextPropagator,
} from "@opentelemetry/core";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { registerInstrumentations } from "@opentelemetry/instrumentation";
import { DocumentLoadInstrumentation } from "@opentelemetry/instrumentation-document-load";
import { FetchInstrumentation } from "@opentelemetry/instrumentation-fetch";
import { UserInteractionInstrumentation } from "@opentelemetry/instrumentation-user-interaction";
import {
	type Resource,
	resourceFromAttributes,
} from "@opentelemetry/resources";
import {
	BatchSpanProcessor,
	ConsoleSpanExporter,
	ParentBasedSampler,
	type Sampler,
	type SpanProcessor,
	TraceIdRatioBasedSampler,
} from "@opentelemetry/sdk-trace-base";
import { WebTracerProvider } from "@opentelemetry/sdk-trace-web";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";
import type { BrowserTelemetryConfig } from "./browser-telemetry-config";

let provider: WebTracerProvider | undefined;

function createSampler(sampleRate: number): Sampler {
	return new ParentBasedSampler({
		root: new TraceIdRatioBasedSampler(sampleRate),
	});
}

function createResource(serviceName: string): Resource {
	return resourceFromAttributes({
		[ATTR_SERVICE_NAME]: serviceName,
	});
}

export function initBrowserTelemetry(config: BrowserTelemetryConfig): void {
	if (!config.enabled) {
		return;
	}

	if (typeof window === "undefined") {
		return;
	}

	if (provider !== undefined) {
		return;
	}

	const spanProcessors: SpanProcessor[] = [];

	if (config.useConsoleExporter) {
		spanProcessors.push(new BatchSpanProcessor(new ConsoleSpanExporter()));
	}

	if (config.otlpEndpoint) {
		const exporter = new OTLPTraceExporter({
			url: config.otlpEndpoint,
		});
		spanProcessors.push(new BatchSpanProcessor(exporter));
	}

	provider = new WebTracerProvider({
		sampler: createSampler(config.sampleRate),
		resource: createResource(config.serviceName),
		spanProcessors,
	});

	provider.register({
		contextManager: new ZoneContextManager(),
		propagator: new CompositePropagator({
			propagators: [
				new W3CTraceContextPropagator(),
				new W3CBaggagePropagator(),
			],
		}),
	});

	registerInstrumentations({
		tracerProvider: provider,
		instrumentations: [
			new FetchInstrumentation({
				propagateTraceHeaderCorsUrls: [...config.propagateTraceHeaderCorsUrls],
				clearTimingResources: true,
			}),
			new DocumentLoadInstrumentation(),
			new UserInteractionInstrumentation({
				eventNames: ["click", "submit"],
			}),
		],
	});
}

export async function shutdownBrowserTelemetry(): Promise<void> {
	if (provider === undefined) {
		return;
	}
	await provider.shutdown();
	provider = undefined;
}

export function getBrowserTelemetryProvider(): WebTracerProvider | undefined {
	return provider;
}
