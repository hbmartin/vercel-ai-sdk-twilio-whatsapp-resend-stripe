import "server-only";

import type {
	ExternalUserAuthority,
	ExternalUserUseCases,
} from "@/modules/external-users";
import { createExternalUserUseCases } from "@/modules/external-users";
import {
	type AttioExternalUserAuthorityConfig,
	type AttioListAuthorityConfig,
	getAttioExternalUserAuthorityConfig,
	getAttioListAuthorityConfig,
	getExternalUserVerificationConfig,
} from "@/modules/external-users/config";
import { createAttioExternalUserAuthority } from "@/modules/external-users/infrastructure/attio-external-user-authority";
import { createAttioListAuthority } from "@/modules/external-users/infrastructure/attio-list-authority";
import { createUnconfiguredExternalUserAuthority } from "@/modules/external-users/infrastructure/unconfigured-external-user-authority";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { createCacheGateway } from "@/modules/kernel/infrastructure/cache";
import type { UserRepository } from "@/modules/users";
import { createUserCacheManager } from "@/modules/users/application/cache/user-cache-invalidator";
import { createUserRepository } from "@/modules/users/infrastructure/drizzle/user-repository-drizzle";
import { getDefaultClock } from "./clock";
import { getObservability } from "./observability";
import { createCachedFactory } from "./shared/singleton";

export interface ExternalUserUseCaseOverrides {
	externalUserAuthority?: ExternalUserAuthority;
	attioExternalUserAuthorityConfig?:
		| AttioExternalUserAuthorityConfig
		| null
		| undefined;
	attioListAuthorityConfig?: AttioListAuthorityConfig | null | undefined;
	userRepository?: UserRepository;
	cacheGateway?: CacheGateway;
	clock?: Clock;
	verificationWindowHours?: number;
}

function createExternalUserUseCasesWithDefaults(
	overrides: ExternalUserUseCaseOverrides = {},
): ExternalUserUseCases {
	const observability = getObservability();
	const cacheGateway = overrides.cacheGateway ?? createCacheGateway();
	const cacheManager = createUserCacheManager({ cacheGateway });
	const config = getExternalUserVerificationConfig();
	const listConfig =
		overrides.attioListAuthorityConfig === undefined
			? getAttioListAuthorityConfig()
			: overrides.attioListAuthorityConfig;
	const attioConfig =
		overrides.attioExternalUserAuthorityConfig === undefined
			? getAttioExternalUserAuthorityConfig()
			: overrides.attioExternalUserAuthorityConfig;

	const externalUserAuthority =
		overrides.externalUserAuthority ??
		(listConfig
			? createAttioListAuthority({
					apiKey: listConfig.apiKey,
					listId: listConfig.listId,
					inviteStatusId: listConfig.inviteStatusId,
					cacheGateway,
					logger: observability.createLogger(
						"external-users.attio-list-authority",
					),
				})
			: attioConfig
				? createAttioExternalUserAuthority({
						apiKey: attioConfig.apiKey,
						logger: observability.createLogger(
							"external-users.attio-authority",
						),
					})
				: createUnconfiguredExternalUserAuthority({
						logger: observability.createLogger(
							"external-users.unconfigured-authority",
						),
					}));

	return createExternalUserUseCases({
		userRepository:
			overrides.userRepository ??
			createUserRepository({
				logger: observability.createLogger("users.repository"),
			}),
		cacheManager,
		cacheGateway,
		externalUserAuthority,
		clock: overrides.clock ?? getDefaultClock(),
		verificationWindowHours:
			overrides.verificationWindowHours ?? config.windowHours,
		resolveUserByPhoneLogger: observability.createLogger(
			"external-users.resolve-user-by-phone",
		),
		updateExternalUserLogger: observability.createLogger(
			"external-users.update-external-user",
		),
		updateExternalInviteStatusLogger: observability.createLogger(
			"external-users.update-external-invite-status",
		),
	});
}

export const getExternalUserUseCases = createCachedFactory<
	ExternalUserUseCases,
	ExternalUserUseCaseOverrides
>(createExternalUserUseCasesWithDefaults);
