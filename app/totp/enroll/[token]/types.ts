import { z } from "zod";
import { totpCodeSchema } from "@/app/(auth)/totp";

export const schema = z.object({
	token: z.string().min(1),
	password: z.string().min(1),
	totpCode: totpCodeSchema,
});

export interface EnrollmentState {
	status:
		| "idle"
		| "success"
		| "invalid"
		| "auth_failed"
		| "totp_invalid"
		| "update_failed"
		| "failed";
}
