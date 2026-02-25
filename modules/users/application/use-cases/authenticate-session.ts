import type { NormalizedEmail } from "@/modules/kernel";
import type { UserId } from "@/modules/kernel/domain";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { PasswordHasher } from "../ports/password-hasher";
import type { UserRepository } from "../ports/user-repository";

export namespace AuthenticateSession {
	export interface Params {
		email: NormalizedEmail;
		password: string;
	}

	export interface Result {
		id: UserId;
		email: string;
		isTotpEnabled: boolean;
		totpSecretEncrypted: string | null;
	}
}

export interface AuthenticateSessionDependencies {
	userRepository: UserRepository;
	passwordHasher: PasswordHasher;
	dummyPasswordHash: string;
	logger?: Logger;
}

export function createAuthenticateSession(
	dependencies: AuthenticateSessionDependencies,
) {
	const logger =
		dependencies.logger ?? createLogger("users.authenticate-session");

	return async function authenticateSession(
		params: AuthenticateSession.Params,
	): Promise<AuthenticateSession.Result | null> {
		const credentials = await dependencies.userRepository.getCredentialsByEmail(
			params.email,
		);

		if (!credentials) {
			logger.info({
				event: "users.authenticate_session.user_not_found",
				details: { email: params.email },
			});
			await dependencies.passwordHasher.compare(
				params.password,
				dependencies.dummyPasswordHash,
			);
			return null;
		}

		if (credentials.kind === "external") {
			logger.info({
				event: "users.authenticate_session.external_user_blocked",
				details: { email: params.email, userId: credentials.id },
			});
			return null;
		}

		if (!credentials.password) {
			logger.info({
				event: "users.authenticate_session.no_password",
				details: { email: params.email, userId: credentials.id },
			});
			await dependencies.passwordHasher.compare(
				params.password,
				dependencies.dummyPasswordHash,
			);
			return null;
		}

		const isValid = await dependencies.passwordHasher.compare(
			params.password,
			credentials.password,
		);

		if (!isValid) {
			logger.info({
				event: "users.authenticate_session.password_mismatch",
				details: { email: params.email, userId: credentials.id },
			});
			return null;
		}

		logger.debug({
			event: "users.authenticate_session.success",
			details: { email: params.email, userId: credentials.id },
		});

		return {
			id: credentials.id,
			email: credentials.email,
			isTotpEnabled: credentials.isTotpEnabled,
			totpSecretEncrypted: credentials.totpSecretEncrypted,
		};
	};
}
