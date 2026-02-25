import "server-only";

import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import { createCacheGateway } from "@/modules/kernel/infrastructure/cache";
import type {
	PasswordHasher,
	PaymentLinkProvider,
	UserRepository,
} from "@/modules/users";
import { createUserUseCases, type UserUseCases } from "@/modules/users";
import { createUserRepository } from "@/modules/users/infrastructure/drizzle/user-repository-drizzle";
import { getDummyPasswordHash } from "@/modules/users/infrastructure/dummy-password";
import { createPasswordHasher } from "@/modules/users/infrastructure/password-hasher-bcrypt";
import { validateTotpTokenDelta } from "@/modules/users/infrastructure/totp/totp-authenticator";
import {
	decryptTotpSecret,
	encryptTotpSecret,
} from "@/modules/users/infrastructure/totp/totp-crypto";
import { getDefaultClock } from "./clock";
import { getObservability } from "./observability";
import { createCachedFactory } from "./shared/singleton";

export interface UserUseCaseOverrides {
	userRepository?: UserRepository;
	passwordHasher?: PasswordHasher;
	cacheGateway?: CacheGateway;
	dummyPasswordHash?: string | undefined;
	paymentLinkProvider?: PaymentLinkProvider;
}

function createUserUseCasesWithDefaults(
	overrides: UserUseCaseOverrides = {},
): UserUseCases {
	const observability = getObservability();

	return createUserUseCases({
		userRepository:
			overrides.userRepository ??
			createUserRepository({
				logger: observability.createLogger("users.repository"),
			}),
		passwordHasher: overrides.passwordHasher ?? createPasswordHasher(),
		cacheGateway: overrides.cacheGateway ?? createCacheGateway(),
		dummyPasswordHash: overrides.dummyPasswordHash ?? getDummyPasswordHash(),
		logger: observability.createLogger("users.authenticate-session"),
		clock: getDefaultClock(),
		encryptTotpSecret,
		decryptTotpSecret,
		validateTotpTokenDelta,
		paymentLinkProvider: overrides.paymentLinkProvider,
	});
}

export const getUserUseCases = createCachedFactory<
	UserUseCases,
	UserUseCaseOverrides
>(createUserUseCasesWithDefaults);
