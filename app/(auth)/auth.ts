import NextAuth, { type DefaultSession, type NextAuthConfig } from "next-auth";
import type { DefaultJWT } from "next-auth/jwt";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { getAuthLockoutService } from "@/app/composition/auth-lockout";
import { getUserUseCases } from "@/app/composition/users";
import { asUserId } from "@/modules/kernel/domain";
import { createLogger } from "@/modules/kernel/observability";
import { getClientIpFromHeaders } from "@/modules/kernel/transport/client-ip";
import type { UserKind } from "@/modules/users/domain";
import { authConfig } from "./auth.config";
import { parseAuthTokenPayload } from "./auth-kind";
import {
	clearPendingTotpState,
	getPendingTotpState,
	totpCodeSchema,
} from "./totp";

const logger = createLogger("auth");

const userUseCases = getUserUseCases();
const AUTH_SESSION_MAX_AGE_SECONDS = 2_592_000; // 30 days

const TotpSchema = z.object({
	totpCode: totpCodeSchema,
});

declare module "next-auth" {
	interface Session extends DefaultSession {
		user: {
			id: string;
			kind: UserKind;
		} & DefaultSession["user"];
	}

	interface User {
		id: string;
		email: string;
		kind: UserKind;
	}
}

declare module "next-auth/jwt" {
	interface JWT extends DefaultJWT {
		id: string;
		kind?: UserKind;
	}
}

const nextAuthConfig: NextAuthConfig = {
	...authConfig,
	session: { strategy: "jwt", maxAge: AUTH_SESSION_MAX_AGE_SECONDS },
	providers: [
		Credentials({
			credentials: {
				email: { label: "Email", type: "email" },
				password: { label: "Password", type: "password" },
				totpCode: { label: "TOTP", type: "text" },
			},
			async authorize(credentials, request) {
				const parsedTotp = TotpSchema.safeParse(credentials);
				if (!parsedTotp.success) {
					logger.warn({
						event: "auth.credentials.totp_validation_failed",
						details: {
							errors: parsedTotp.error.flatten().fieldErrors,
						},
					});
					return null;
				}

				const ipAddress = getClientIpFromHeaders(request.headers);
				if (!ipAddress) {
					logger.warn({
						event: "auth.credentials.ip_unavailable",
					});
				}

				const pending = await getPendingTotpState();
				if (!pending) {
					logger.warn({
						event: "auth.credentials.totp_pending_missing",
					});
					return null;
				}

				const authLockoutService = getAuthLockoutService();

				const lockoutStatus = await authLockoutService.getTotpLockoutStatus({
					userId: pending.userId,
					ipAddress,
				});
				if (lockoutStatus.state === "locked") {
					logger.warn({
						event: "auth.credentials.totp_lockout_active",
						details: {
							userId: pending.userId,
							retryAfterSeconds: lockoutStatus.retryAfterSeconds,
						},
					});
					return null;
				}

				const verified = await userUseCases.verifyUserTotp({
					userId: asUserId(pending.userId),
					token: parsedTotp.data.totpCode,
				});

				if (!verified.success) {
					const failedStatus = await authLockoutService.registerTotpFailure({
						userId: pending.userId,
						ipAddress,
						email: pending.email,
					});
					logger.warn({
						event: "auth.credentials.totp_verification_failed",
						details: {
							userId: pending.userId,
							state: failedStatus.state,
							...(failedStatus.state === "locked" && {
								retryAfterSeconds: failedStatus.retryAfterSeconds,
							}),
						},
					});
					return null;
				}

				await Promise.all([
					clearPendingTotpState({ token: pending.token }),
					authLockoutService.clearTotpFailures({
						userId: pending.userId,
						ipAddress,
					}),
				]);

				return {
					id: pending.userId,
					email: pending.email,
					kind: "internal",
				};
			},
		}),
	],
	callbacks: {
		jwt({ token, user }) {
			if (user) {
				token.id = user.id;
				token.kind = user.kind;
			} else {
				const parsed = parseAuthTokenPayload(token);
				if (parsed.id) {
					token.id = parsed.id;
				}
				if (parsed.kind) {
					token.kind = parsed.kind;
				}
			}

			return token;
		},
		session({ session, token }) {
			if (session.user) {
				if (token.id) {
					session.user.id = token.id;
				}
				session.user.kind = token.kind ?? "external";
			}

			return session;
		},
	},
	logger: {
		warn: (code: string) =>
			logger.warn({ event: "auth.nextauth.warning", details: { code } }),
		error: (error: Error) =>
			logger.error({
				event: "auth.nextauth.error",
				error: error.message,
				details: { name: error.name, stack: error.stack },
			}),
		debug: (message: string, metadata?: unknown) =>
			logger.debug({
				event: "auth.nextauth.debug",
				details: { message, metadata },
			}),
	},
};

export const {
	handlers: { GET, POST },
	auth,
	signIn,
	signOut,
} = NextAuth(nextAuthConfig);
