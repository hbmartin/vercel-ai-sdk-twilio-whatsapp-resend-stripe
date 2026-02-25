import type { UserId } from "@/modules/kernel/domain";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { UserRepository } from "../ports/user-repository";

export namespace SetUserTotp {
	export interface Params {
		userId: UserId;
		secret: string;
		lastUsedAt?: Date | undefined;
	}
}

export interface SetUserTotpDependencies {
	userRepository: UserRepository;
	encryptSecret: (secret: string) => string;
	logger?: Logger;
}

export function createSetUserTotp(dependencies: SetUserTotpDependencies) {
	const logger = dependencies.logger ?? createLogger("users.set-user-totp");

	return async function setUserTotp(
		params: SetUserTotp.Params,
	): Promise<boolean> {
		const encryptedSecret = dependencies.encryptSecret(params.secret);
		const updated = await dependencies.userRepository.setTotp({
			id: params.userId,
			encryptedSecret,
			lastTotpUsedAt: params.lastUsedAt,
		});

		logger.info({
			event: "users.set_user_totp.result",
			details: { userId: params.userId, updated },
		});

		return updated;
	};
}
