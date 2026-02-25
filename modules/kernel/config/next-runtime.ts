import { z } from "zod";
import { baseEnvSchema, parseEnv } from "./env-schema";

const nextRuntimeSchema = z.enum(["nodejs", "edge"]).optional();

const envSchema = baseEnvSchema.extend({
	NEXT_RUNTIME: nextRuntimeSchema,
});

const env = parseEnv(envSchema);

export type NextRuntime = z.infer<typeof nextRuntimeSchema>;

export function getNextRuntime(): NextRuntime {
	return env.NEXT_RUNTIME;
}

export const isNodeRuntime = env.NEXT_RUNTIME === "nodejs";
export const isEdgeRuntime = env.NEXT_RUNTIME === "edge";
