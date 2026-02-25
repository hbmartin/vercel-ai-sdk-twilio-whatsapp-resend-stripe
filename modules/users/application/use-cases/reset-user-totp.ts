import type { UserId } from "@/modules/kernel/domain";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { UserRepository } from "../ports/user-repository";

export namespace ResetUserTotp {
	export interface Params {
		userId: UserId;
	}
}

export interface ResetUserTotpDependencies {
	userRepository: UserRepository;
	logger?: Logger;
}

export function createResetUserTotp(dependencies: ResetUserTotpDependencies) {
	const logger = dependencies.logger ?? createLogger("users.reset-user-totp");

	return async function resetUserTotp(
		params: ResetUserTotp.Params,
	): Promise<boolean> {
		const updated = await dependencies.userRepository.resetTotp(params.userId);
		logger.info({
			event: "users.reset_user_totp.result",
			details: { userId: params.userId, updated },
		});
		return updated;
	};
}
