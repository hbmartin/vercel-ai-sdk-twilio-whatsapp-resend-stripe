/** biome-ignore-all lint/suspicious/useAwait: tracing callbacks return Promises */
import "server-only";

import { SpanStatusCode, trace } from "@opentelemetry/api";
import { createClient, type EdgeConfigClient } from "@vercel/edge-config";
import type { z } from "zod";
import type { EdgeConfigPort } from "@/modules/kernel/application/ports/edge-config";
import { createLogger } from "@/modules/kernel/observability";

const logger = createLogger("edge-config");

const tracer = trace.getTracer("edge-config");

/**
 * Vercel Edge Config adapter implementing EdgeConfigPort.
 * Provides ultra-fast reads from Vercel's edge network.
 * Used for LLM prompts, feature flags, and configuration.
 */
export class VercelEdgeConfigAdapter implements EdgeConfigPort {
	private readonly client: EdgeConfigClient;

	/**
	 * Creates an Edge Config client with lazy initialization.
	 * The SDK's createClient() does not validate the connection immediately;
	 * errors (invalid connection string, network issues) surface on first read.
	 * Read methods use try/catch and return null (or false for flags) to fail closed.
	 * Add a health-check method if eager startup validation is ever required.
	 */
	constructor(connectionString?: string) {
		this.client = createClient(connectionString);
	}

	async getString(key: string): Promise<string | null> {
		return tracer.startActiveSpan("edgeconfig.get", async (span) => {
			span.setAttribute("edgeconfig.key", key);

			try {
				const value = await this.client.get(key);
				span.setAttribute("edgeconfig.hit", value !== undefined);
				if (typeof value === "string") {
					span.setStatus({ code: SpanStatusCode.OK });
					return value;
				}

				if (value !== undefined) {
					// Value exists but is not a string, which is unexpected.
					span.setAttribute("edgeconfig.validation_error", true);
					span.setStatus({ code: SpanStatusCode.ERROR });
					return null;
				}
				span.setStatus({ code: SpanStatusCode.OK });
				return null;
			} catch (error) {
				const err = error as Error;
				logger.error({
					event: "edge-config.get.failed",
					error: err.message,
					details: { key, stack: err.stack },
				});
				span.recordException(err);
				span.setStatus({ code: SpanStatusCode.ERROR });
				return null;
			} finally {
				span.end();
			}
		});
	}

	async get<T>(key: string, schema: z.ZodType<T>): Promise<T | null> {
		return tracer.startActiveSpan("edgeconfig.getTyped", async (span) => {
			span.setAttribute("edgeconfig.key", key);

			try {
				const raw = await this.client.get(key);
				if (raw === undefined) {
					span.setAttribute("edgeconfig.hit", false);
					span.setStatus({ code: SpanStatusCode.OK });
					return null;
				}

				span.setAttribute("edgeconfig.hit", true);
				const parsed = schema.safeParse(raw);

				if (!parsed.success) {
					span.setAttribute("edgeconfig.validation_error", true);
					logger.error({
						event: "edge-config.validation.failed",
						error: parsed.error.message,
						details: { key },
					});
					span.setStatus({ code: SpanStatusCode.OK });
					return null;
				}

				span.setStatus({ code: SpanStatusCode.OK });
				return parsed.data;
			} catch (error) {
				span.recordException(error as Error);
				span.setStatus({ code: SpanStatusCode.ERROR });
				return null;
			} finally {
				span.end();
			}
		});
	}

	async isEnabled(flagKey: string): Promise<boolean> {
		return tracer.startActiveSpan("edgeconfig.flag", async (span) => {
			span.setAttribute("edgeconfig.flag", flagKey);

			try {
				const value = await this.client.get<boolean>(flagKey);
				const enabled = value === true;
				span.setAttribute("edgeconfig.enabled", enabled);
				span.setStatus({ code: SpanStatusCode.OK });
				return enabled;
			} catch (error) {
				span.recordException(error as Error);
				span.setStatus({ code: SpanStatusCode.ERROR });
				// Fail closed for feature flags
				return false;
			} finally {
				span.end();
			}
		});
	}
}
