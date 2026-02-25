import "server-only";

import { z } from "zod";
import { baseEnvSchema, parseEnv } from "@/modules/kernel/config/env-schema";

const envSchema = baseEnvSchema.extend({
	ATTIO_API_KEY: z
		.string()
		.trim()
		.optional()
		.transform((value) => (value === "" ? undefined : value)),
	ATTIO_EVENTS_OBJECT_ID: z
		.string()
		.trim()
		.optional()
		.transform((value) => (value === "" ? undefined : value)),
});

type EventsEnv = z.infer<typeof envSchema>;
let cachedEnv: EventsEnv | undefined;

function getEnv(): EventsEnv {
	if (cachedEnv === undefined) {
		cachedEnv = parseEnv(envSchema);
	}
	return cachedEnv;
}

export interface AttioEventsConfig {
	apiKey: string;
	eventsObjectId: string;
}

export function getAttioEventsConfig(): AttioEventsConfig | null {
	const env = getEnv();
	const apiKey = env.ATTIO_API_KEY;
	const eventsObjectId = env.ATTIO_EVENTS_OBJECT_ID;
	if (!(apiKey && eventsObjectId)) {
		return null;
	}

	return {
		apiKey,
		eventsObjectId,
	};
}
