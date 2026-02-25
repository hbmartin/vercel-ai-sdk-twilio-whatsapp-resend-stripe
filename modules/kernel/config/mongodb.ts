import { z } from "zod";
import { baseEnvSchema, parseEnv } from "./env-schema";

const envSchema = baseEnvSchema.extend({
	MONGODB_URI: z.string().min(1).optional(),
	MONGODB_DATABASE: z.string().min(1).default("chatbot"),
});

const env = parseEnv(envSchema);

export interface MongoDbConfig {
	uri: string | undefined;
	database: string;
}

export function getMongoDbConfig(): MongoDbConfig {
	return {
		uri: env.MONGODB_URI,
		database: env.MONGODB_DATABASE,
	};
}
