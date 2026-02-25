import type { z } from "zod";
import { baseEnvSchema, parseEnv } from "@/modules/kernel/config/env-schema";
import {
	type E164PhoneNumber,
	e164PhoneNumberSchema,
} from "@/modules/kernel/domain";

const envSchema = baseEnvSchema.extend({
	TWILIO_WHATSAPP_FROM: e164PhoneNumberSchema,
});

type SenderEnv = z.infer<typeof envSchema>;
let cachedEnv: SenderEnv | undefined;

function getEnv(): SenderEnv {
	if (cachedEnv === undefined) {
		cachedEnv = parseEnv(envSchema);
	}
	return cachedEnv;
}

export function getWhatsAppSenderNumber(): E164PhoneNumber {
	return getEnv().TWILIO_WHATSAPP_FROM;
}
