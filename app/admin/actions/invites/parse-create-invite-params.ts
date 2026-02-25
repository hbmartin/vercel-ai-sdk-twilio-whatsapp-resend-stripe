import { z } from "zod";
import { normalizedEmailSchema } from "@/modules/kernel";
import { e164PhoneNumberSchema, userNameSchema } from "@/modules/kernel/domain";
import {
	externalRefSchema,
	externalServiceIdSchema,
} from "@/modules/users/domain/external-service";

export const MAX_TRIAL_DAYS = 100;

export const createInviteParamsSchema = z.object({
	email: normalizedEmailSchema,
	name: userNameSchema,
	phone: e164PhoneNumberSchema,
	externalRef: externalRefSchema,
	externalSource: externalServiceIdSchema,
	trialDaysOverride: z
		.number()
		.int()
		.nonnegative()
		.max(MAX_TRIAL_DAYS)
		.optional(),
});

export type CreateInviteParams = z.infer<typeof createInviteParamsSchema>;
