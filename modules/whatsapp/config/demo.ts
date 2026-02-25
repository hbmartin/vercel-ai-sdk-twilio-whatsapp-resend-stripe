import "server-only";

import { z } from "zod";
import { baseEnvSchema, parseEnv } from "@/modules/kernel/config/env-schema";
import {
	type E164PhoneNumber,
	e164PhoneNumberSchema,
} from "@/modules/kernel/domain";

const CSV_SEPARATOR = ",";

const demoPhoneNumbersSchema = z
	.string()
	.optional()
	.default("")
	.transform((raw) =>
		raw
			.split(CSV_SEPARATOR)
			.map((entry) => entry.trim())
			.filter((entry) => entry.length > 0),
	)
	.pipe(z.array(e164PhoneNumberSchema))
	.transform((entries) => new Set<E164PhoneNumber>(entries));

const demoEnvSchema = baseEnvSchema.extend({
	DEMO_PHONE_NUMBERS: demoPhoneNumbersSchema,
});

function parseDemoPhoneNumbers(): Set<E164PhoneNumber> {
	const { DEMO_PHONE_NUMBERS } = parseEnv(demoEnvSchema);
	return DEMO_PHONE_NUMBERS;
}

export interface DemoConfig {
	isDemoPhoneNumber: (phone: E164PhoneNumber) => boolean;
}

let cachedDemoConfig: DemoConfig | undefined;

export function getDemoConfig(): DemoConfig {
	if (cachedDemoConfig) {
		return cachedDemoConfig;
	}
	const demoPhones = parseDemoPhoneNumbers();
	cachedDemoConfig = {
		isDemoPhoneNumber: (phone) => demoPhones.has(phone),
	};
	return cachedDemoConfig;
}
