import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { Logger } from "@/modules/kernel/observability";
import { createUserCacheManager } from "./application/cache/user-cache-invalidator";
import type { PasswordHasher } from "./application/ports/password-hasher";
import type { PaymentLinkProvider } from "./application/ports/payment-link-provider";
import type { UserRepository } from "./application/ports/user-repository";
import { createAuthenticateSession } from "./application/use-cases/authenticate-session";
import { createCompleteOnboarding } from "./application/use-cases/complete-onboarding";
import { createCreateUser } from "./application/use-cases/create-user";
import { createDeleteUser } from "./application/use-cases/delete-user";
import { createGetAuthCredentialsByEmail } from "./application/use-cases/get-auth-credentials-by-email";
import { createGetAuthCredentialsById } from "./application/use-cases/get-auth-credentials-by-id";
import { createGetFunnelData } from "./application/use-cases/get-funnel-data";
import { createGetUserByEmail } from "./application/use-cases/get-user-by-email";
import { createGetUserByExternalRef } from "./application/use-cases/get-user-by-external-ref";
import { createGetUserById } from "./application/use-cases/get-user-by-id";
import { createGetUserByPhone } from "./application/use-cases/get-user-by-phone";
import { createGetUsersByExternalRefs } from "./application/use-cases/get-users-by-external-refs";
import { createInvalidateUserByExternalRefCache } from "./application/use-cases/invalidate-user-by-external-ref-cache";
import { createListUsersPaginated } from "./application/use-cases/list-users-paginated";
import { createResetUserTotp } from "./application/use-cases/reset-user-totp";
import { createSetUserTotp } from "./application/use-cases/set-user-totp";
import { createUpdateUser } from "./application/use-cases/update-user";
import { createVerifyUserTotp } from "./application/use-cases/verify-user-totp";

export interface UserUseCases {
	createUser: ReturnType<typeof createCreateUser>;
	getUserByEmail: ReturnType<typeof createGetUserByEmail>;
	getAuthCredentialsByEmail: ReturnType<typeof createGetAuthCredentialsByEmail>;
	getAuthCredentialsById: ReturnType<typeof createGetAuthCredentialsById>;
	getUserByExternalRef: ReturnType<typeof createGetUserByExternalRef>;
	getUsersByExternalRefs: ReturnType<typeof createGetUsersByExternalRefs>;
	invalidateUserByExternalRefCache: ReturnType<
		typeof createInvalidateUserByExternalRefCache
	>;
	getUserById: ReturnType<typeof createGetUserById>;
	getUserByPhone: ReturnType<typeof createGetUserByPhone>;
	updateUser: ReturnType<typeof createUpdateUser>;
	deleteUser: ReturnType<typeof createDeleteUser>;
	authenticateSession: ReturnType<typeof createAuthenticateSession>;
	listUsersPaginated: ReturnType<typeof createListUsersPaginated>;
	setUserTotp: ReturnType<typeof createSetUserTotp>;
	verifyUserTotp: ReturnType<typeof createVerifyUserTotp>;
	resetUserTotp: ReturnType<typeof createResetUserTotp>;
	completeOnboarding: ReturnType<typeof createCompleteOnboarding>;
	getFunnelData: ReturnType<typeof createGetFunnelData>;
}

export function createUserUseCases(dependencies: {
	userRepository: UserRepository;
	passwordHasher: PasswordHasher;
	cacheGateway: CacheGateway;
	dummyPasswordHash: string;
	logger: Logger;
	clock: Clock;
	encryptTotpSecret: (secret: string) => string;
	decryptTotpSecret: (encryptedSecret: string) => string | null;
	validateTotpTokenDelta: (params: {
		secret: string;
		token: string;
	}) => number | null;
	paymentLinkProvider?: PaymentLinkProvider;
}): UserUseCases {
	const {
		userRepository,
		passwordHasher,
		cacheGateway,
		dummyPasswordHash,
		logger,
		encryptTotpSecret,
		decryptTotpSecret,
		validateTotpTokenDelta,
	} = dependencies;

	const cacheManager = createUserCacheManager({ cacheGateway });

	return {
		createUser: createCreateUser({ userRepository, passwordHasher }),
		getUserByEmail: createGetUserByEmail({ userRepository, cacheGateway }),
		getAuthCredentialsByEmail: createGetAuthCredentialsByEmail({
			userRepository,
		}),
		getAuthCredentialsById: createGetAuthCredentialsById({ userRepository }),
		getUserByExternalRef: createGetUserByExternalRef({
			userRepository,
			cacheGateway,
		}),
		getUsersByExternalRefs: createGetUsersByExternalRefs({
			userRepository,
			cacheGateway,
		}),
		invalidateUserByExternalRefCache: createInvalidateUserByExternalRefCache({
			cacheGateway,
		}),
		getUserById: createGetUserById({ userRepository }),
		getUserByPhone: createGetUserByPhone({ userRepository, cacheGateway }),
		updateUser: createUpdateUser({
			userRepository,
			passwordHasher,
			cacheManager,
		}),
		deleteUser: createDeleteUser({ userRepository, cacheManager }),
		authenticateSession: createAuthenticateSession({
			userRepository,
			passwordHasher,
			dummyPasswordHash,
			logger,
		}),
		listUsersPaginated: createListUsersPaginated({ userRepository }),
		setUserTotp: createSetUserTotp({
			userRepository,
			encryptSecret: encryptTotpSecret,
		}),
		verifyUserTotp: createVerifyUserTotp({
			userRepository,
			decryptSecret: decryptTotpSecret,
			validateTokenDelta: validateTotpTokenDelta,
			clock: dependencies.clock,
		}),
		resetUserTotp: createResetUserTotp({ userRepository }),
		completeOnboarding: createCompleteOnboarding({
			userRepository,
			clock: dependencies.clock,
			logger,
			paymentLinkProvider: dependencies.paymentLinkProvider,
		}),
		getFunnelData: createGetFunnelData({
			userRepository,
			clock: dependencies.clock,
		}),
	};
}
