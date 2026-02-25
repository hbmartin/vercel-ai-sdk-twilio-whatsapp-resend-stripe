import { z } from "zod";
import { baseEnvSchema, parseEnv } from "./env-schema";

const envSchema = baseEnvSchema.extend({
	VERCEL_GIT_COMMIT_REF: z.string().optional(),
	VERCEL_GIT_COMMIT_MESSAGE: z.string().optional(),
});

const env = parseEnv(envSchema);

export interface VercelGitInfo {
	branch: string | null;
	commitMessage: string | null;
}

export function getVercelGitInfo(): VercelGitInfo {
	return {
		branch: env.VERCEL_GIT_COMMIT_REF ?? null,
		commitMessage: env.VERCEL_GIT_COMMIT_MESSAGE ?? null,
	};
}
