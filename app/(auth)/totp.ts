import { cookies } from "next/headers";
import { z } from "zod";
import {
	type FinalizeEnrollmentResult,
	getTotpAuthService,
} from "@/app/composition/totp-auth";
import type { NormalizedEmail } from "@/modules/kernel";
import { isDevelopmentEnvironment } from "@/modules/kernel/config/environment";

export const totpCodeSchema = z.string().regex(/^\d{6}$/);

const PENDING_COOKIE = isDevelopmentEnvironment
	? "auth-totp-pending"
	: "__Host-auth-totp-pending";

export async function createPendingTotpState(params: {
	userId: string;
	email: NormalizedEmail;
}): Promise<void> {
	const token = await getTotpAuthService().createPendingToken(params);
	const cookieStore = await cookies();
	cookieStore.set(PENDING_COOKIE, token, {
		httpOnly: true,
		secure: !isDevelopmentEnvironment,
		sameSite: "lax",
		path: "/",
		maxAge: 600,
	});
}

export async function getPendingTotpState(): Promise<{
	token: string;
	userId: string;
	email: NormalizedEmail;
} | null> {
	const cookieStore = await cookies();
	const token = cookieStore.get(PENDING_COOKIE)?.value;
	if (!token) {
		return null;
	}

	const pending = await getTotpAuthService().getPending({ token });
	return pending ? { token, ...pending } : null;
}

export async function clearPendingTotpState(params: {
	token: string;
}): Promise<void> {
	const cookieStore = await cookies();
	await getTotpAuthService().clearPending({ token: params.token });
	cookieStore.delete(PENDING_COOKIE);
}

export function hasActiveTotpEnrollmentLink(params: {
	userId: string;
}): Promise<boolean> {
	return getTotpAuthService().hasActiveEnrollmentLink(params);
}

export async function issueEnrollmentLink(params: {
	userId: string;
	email: NormalizedEmail;
}): Promise<void> {
	await getTotpAuthService().issueEnrollmentLink(params);
}

export function getEnrollmentState(
	token: string,
): Promise<{ userId: string; email: NormalizedEmail; secret: string } | null> {
	return getTotpAuthService().getEnrollmentState(token);
}

export function finalizeEnrollment(params: {
	token: string;
	password: string;
	totpCode: string;
}): Promise<FinalizeEnrollmentResult> {
	return getTotpAuthService().finalizeEnrollment(params);
}

export function buildTotpUri(params: {
	email: NormalizedEmail;
	secret: string;
}): string {
	return getTotpAuthService().buildTotpUri(params);
}
