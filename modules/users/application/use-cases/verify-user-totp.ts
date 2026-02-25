import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { UserId } from "@/modules/kernel/domain";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import { TOTP_WINDOW_MS } from "../../domain";
import type { UserRepository } from "../ports/user-repository";

export namespace VerifyUserTotp {
	export type FailureReason =
		| "totp_not_configured"
		| "secret_decrypt_failed"
		| "invalid_token"
		| "replayed_token";

	export type Result =
		| { success: true }
		| { success: false; reason: FailureReason };

	export interface Params {
		userId: UserId;
		token: string;
	}
}

export interface VerifyUserTotpDependencies {
	userRepository: UserRepository;
	decryptSecret: (encryptedSecret: string) => string | null;
	validateTokenDelta: (params: {
		secret: string;
		token: string;
	}) => number | null;
	clock: Clock;
	logger?: Logger;
}

export function createVerifyUserTotp(dependencies: VerifyUserTotpDependencies) {
	const logger = dependencies.logger ?? createLogger("users.verify-user-totp");
	async function recordFailedAttempt(_params: {
		userId: UserId;
		reason: "invalid_token" | "replayed_token";
	}): Promise<void> {
		// will happen in future spec
	}

	return async function verifyUserTotp(
		params: VerifyUserTotp.Params,
	): Promise<VerifyUserTotp.Result> {
		const credentials = await dependencies.userRepository.getCredentialsById(
			params.userId,
		);
		if (!(credentials?.isTotpEnabled && credentials.totpSecretEncrypted)) {
			return { success: false, reason: "totp_not_configured" };
		}

		const secret = dependencies.decryptSecret(credentials.totpSecretEncrypted);
		if (!secret) {
			return { success: false, reason: "secret_decrypt_failed" };
		}

		const tokenDelta = dependencies.validateTokenDelta({
			secret,
			token: params.token,
		});
		if (tokenDelta === null) {
			await recordFailedAttempt({
				userId: params.userId,
				reason: "invalid_token",
			});
			return { success: false, reason: "invalid_token" };
		}

		const now = dependencies.clock.now();
		const nowWindowIndex = Math.floor(now.getTime() / TOTP_WINDOW_MS);
		const acceptedWindowIndex = nowWindowIndex + tokenDelta;
		// Store the canonical window-start timestamp so replay checks are deterministic.
		const windowStartedAt = new Date(acceptedWindowIndex * TOTP_WINDOW_MS);

		const consumed = await dependencies.userRepository.consumeTotpWindow({
			id: params.userId,
			windowStartedAt,
		});

		if (!consumed) {
			await recordFailedAttempt({
				userId: params.userId,
				reason: "replayed_token",
			});
			return { success: false, reason: "replayed_token" };
		}

		logger.info({
			event: "users.verify_user_totp.success",
			details: { userId: params.userId },
		});
		return { success: true };
	};
}
