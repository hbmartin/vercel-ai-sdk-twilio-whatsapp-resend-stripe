import "server-only";

import { z } from "zod";
import { baseEnvSchema, parseEnv } from "@/modules/kernel/config/env-schema";

const envSchema = baseEnvSchema.extend({
	ATTIO_API_KEY: z
		.string()
		.trim()
		.optional()
		.transform((val) => (val === "" ? undefined : val)),
	ATTIO_LIST_ID: z
		.string()
		.trim()
		.optional()
		.transform((val) => (val === "" ? undefined : val)),
	ATTIO_INVITE_STATUS_ID: z
		.string()
		.trim()
		.optional()
		.transform((val) => (val === "" ? undefined : val)),
	ATTIO_POST_PAYMENT_STATUS_ID: z
		.string()
		.trim()
		.optional()
		.transform((val) => (val === "" ? undefined : val)),
});

type ExternalUsersEnv = z.infer<typeof envSchema>;
let cachedEnv: ExternalUsersEnv | undefined;

function getEnv(): ExternalUsersEnv {
	if (cachedEnv === undefined) {
		cachedEnv = parseEnv(envSchema);
	}
	return cachedEnv;
}

export interface AttioExternalUserAuthorityConfig {
	apiKey: string;
}

export function getAttioExternalUserAuthorityConfig(): AttioExternalUserAuthorityConfig | null {
	const env = getEnv();
	const apiKey = env.ATTIO_API_KEY;
	if (!apiKey) {
		return null;
	}

	return { apiKey };
}

export interface AttioListAuthorityConfig {
	apiKey: string;
	listId: string;
	inviteStatusId?: string | undefined;
	postPaymentStatusId?: string | undefined;
}

export function getAttioListAuthorityConfig(): AttioListAuthorityConfig | null {
	const env = getEnv();
	const apiKey = env.ATTIO_API_KEY;
	const listId = env.ATTIO_LIST_ID;
	if (!(apiKey && listId)) {
		return null;
	}

	return {
		apiKey,
		listId,
		inviteStatusId: env.ATTIO_INVITE_STATUS_ID,
		postPaymentStatusId: env.ATTIO_POST_PAYMENT_STATUS_ID,
	};
}
