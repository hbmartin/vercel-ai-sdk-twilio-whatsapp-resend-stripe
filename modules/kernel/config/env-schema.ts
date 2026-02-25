import { z } from "zod";
import { ConfigurationError } from "@/modules/kernel/domain";

export const baseEnvSchema = z
	.object({
		NODE_ENV: z.string().optional(),
		VERCEL_ENV: z.string().optional(),
		VERCEL_URL: z.string().optional(),
		VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
		SKIP_ENV_VALIDATION: z.string().optional(),
	})
	.passthrough();

function formatZodError(error: z.ZodError): string {
	return error.issues
		.map((issue) => `${issue.path.join(".")}: ${issue.message}`)
		.join("; ");
}

export function parseEnv<TSchema extends z.ZodTypeAny>(
	schema: TSchema,
): z.infer<TSchema> {
	const parsed = schema.safeParse(process.env);

	if (!parsed.success) {
		throw new ConfigurationError(
			`Invalid environment configuration: ${formatZodError(parsed.error)}`,
			{ issues: parsed.error.issues },
		);
	}

	return parsed.data;
}
