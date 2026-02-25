import { z } from "zod";
import { normalizedEmailSchema } from "@/modules/kernel";
import {
	asUserId,
	e164PhoneNumberSchema,
	userNameSchema,
} from "@/modules/kernel/domain";
import { user as userTable } from "@/modules/kernel/infrastructure/db/schema";
import type { User } from "@/modules/users";
import { parseUserRecord } from "@/modules/users";
import { userKindSchema, userStatusSchema } from "@/modules/users/domain";

const userIdSchema = z.string().transform(asUserId);

export const adminUserIdentitySchema = z.object({
	name: userNameSchema,
	email: normalizedEmailSchema,
	phone: e164PhoneNumberSchema,
	kind: userKindSchema,
	status: userStatusSchema,
	externalSource: z.string().nullable(),
	externalRef: z.string().nullable(),
	lastExternalVerificationAt: z.coerce.date().nullable(),
});

export const adminUserRowSchema = adminUserIdentitySchema.extend({
	id: userIdSchema,
});

export const adminUserSelection = {
	id: userTable.id,
	name: userTable.name,
	email: userTable.email,
	phone: userTable.phone,
	kind: userTable.kind,
	status: userTable.status,
	externalSource: userTable.externalSource,
	externalRef: userTable.externalRef,
	lastExternalVerificationAt: userTable.lastExternalVerificationAt,
} as const;

export type AdminUserIdentityRow = z.infer<typeof adminUserIdentitySchema>;
export type AdminUserRow = z.infer<typeof adminUserRowSchema>;

export function parseAdminUserRow(row: AdminUserRow): User {
	return parseUserRecord(row);
}
