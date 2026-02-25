import { z } from "zod";
import { type NormalizedEmail, normalizedEmailSchema } from "@/modules/kernel";
import {
	asUserId,
	e164PhoneNumberSchema,
	getNameFromEmail,
	toUserName,
	type UserId,
	type UserName,
	userNameSchema,
	userStatusSchema,
} from "@/modules/kernel/domain";
import { externalRefSchema, externalServiceIdSchema } from "./external-service";
import { onboardingRecordSchema } from "./onboarding-profile";

export type { UserName } from "@/modules/kernel/domain";
export {
	isPendingPaymentUserStatus,
	USER_STATUSES,
	type UserStatus,
	userStatusSchema,
} from "@/modules/kernel/domain";

export const userKindSchema = z.enum(["internal", "external"]);
export type UserKind = z.infer<typeof userKindSchema>;

const baseUserSchema = z.object({
	id: z.string().transform(asUserId),
	email: normalizedEmailSchema,
	phone: e164PhoneNumberSchema,
	name: userNameSchema,
	status: userStatusSchema,
	onboardingProfile: onboardingRecordSchema.nullable().optional(),
	onboardingSummary: z.string().nullable().optional(),
});

const internalUserSchema = baseUserSchema.extend({
	kind: z.literal("internal"),
});

const externalUserSchema = baseUserSchema.extend({
	kind: z.literal("external"),
	externalSource: externalServiceIdSchema,
	externalRef: externalRefSchema,
	lastExternalVerificationAt: z.date().nullable(),
});

export const userSchema = z.discriminatedUnion("kind", [
	internalUserSchema,
	externalUserSchema,
]);

export type InternalUser = z.infer<typeof internalUserSchema>;
export type ExternalUser = z.infer<typeof externalUserSchema>;
export type User = z.infer<typeof userSchema>;

export interface AuthCredentials {
	id: UserId;
	email: NormalizedEmail;
	password: string | null;
	kind: UserKind;
	totpSecretEncrypted: string | null;
	isTotpEnabled: boolean;
	lastTotpUsedAt: Date | null;
}

export interface UserRecord {
	id: string;
	email: string;
	phone: string;
	name: string;
	kind: string;
	status: string;
	externalSource?: string | null;
	externalRef?: string | null;
	lastExternalVerificationAt?: Date | null;
	onboardingProfile?: Record<string, unknown> | null;
	onboardingSummary?: string | null;
}

function resolveUserName(
	name: string | null | undefined,
	email: string,
): UserName {
	try {
		return toUserName(name ?? "");
	} catch {
		return getNameFromEmail(email);
	}
}

export function parseUserRecord(record: UserRecord): User {
	const kind = userKindSchema.parse(record.kind);
	const name = resolveUserName(record.name, record.email);

	const baseData = {
		id: record.id,
		email: record.email,
		phone: record.phone,
		name,
		status: userStatusSchema.parse(record.status),
		kind,
		onboardingProfile: record.onboardingProfile ?? null,
		onboardingSummary: record.onboardingSummary ?? null,
	};

	if (kind === "external") {
		return userSchema.parse({
			...baseData,
			externalSource: record.externalSource,
			externalRef: record.externalRef,
			lastExternalVerificationAt: record.lastExternalVerificationAt ?? null,
		});
	}

	return userSchema.parse(baseData);
}
