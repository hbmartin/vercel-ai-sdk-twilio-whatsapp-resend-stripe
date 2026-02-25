import type { DefaultJWT } from "next-auth/jwt";
import { z } from "zod";
import { type UserKind, userKindSchema } from "@/modules/users/domain";

const legacyUserTypeSchema = z.enum(["regular", "external", "internal"]);

type LegacyUserType = z.infer<typeof legacyUserTypeSchema>;

const legacyUserKindMap: Record<LegacyUserType, UserKind> = {
	regular: "internal",
	internal: "internal",
	external: "external",
};

export interface ParsedAuthTokenPayload {
	id?: string | undefined;
	kind?: UserKind | undefined;
}

type AuthTokenLike = DefaultJWT & {
	id?: unknown;
	kind?: unknown;
	type?: unknown;
	sub?: unknown;
};

export function parseAuthTokenPayload(
	token: AuthTokenLike,
): ParsedAuthTokenPayload {
	const parseNonEmptyString = (value: unknown): string | undefined =>
		typeof value === "string" && value.trim().length > 0 ? value : undefined;

	const id = parseNonEmptyString(token.id);
	const sub = parseNonEmptyString(token.sub);

	const parsedKind = userKindSchema.safeParse(token.kind);
	if (parsedKind.success) {
		return { id: id ?? sub, kind: parsedKind.data };
	}

	const parsedLegacyType = legacyUserTypeSchema.safeParse(token.type);
	if (parsedLegacyType.success) {
		return { id: id ?? sub, kind: legacyUserKindMap[parsedLegacyType.data] };
	}

	return { id: id ?? sub };
}
