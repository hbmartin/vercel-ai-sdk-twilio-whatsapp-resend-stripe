import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { Logger } from "@/modules/kernel/observability";
import type { UserRepository } from "@/modules/users";
import type { UserCacheManager } from "@/modules/users/application/cache/user-cache-invalidator";
import type { ExternalUserAuthority } from "./application/ports/external-user-authority";
import { createGetEnrichedProfile } from "./application/use-cases/get-enriched-profile";
import { createGetFilterListOptions } from "./application/use-cases/get-filter-list-options";
import { createListExternalUsers } from "./application/use-cases/list-external-users";
import { createResolveUserByPhone } from "./application/use-cases/resolve-user-by-phone";
import { createUpdateExternalInviteStatus } from "./application/use-cases/update-external-invite-status";
import { createUpdateExternalUser } from "./application/use-cases/update-external-user";

export interface ExternalUserUseCases {
	resolveUserByPhone: ReturnType<typeof createResolveUserByPhone>;
	updateExternalUser: ReturnType<typeof createUpdateExternalUser>;
	updateExternalInviteStatus: ReturnType<
		typeof createUpdateExternalInviteStatus
	>;
	listExternalUsers: ReturnType<typeof createListExternalUsers>;
	getFilterListOptions: ReturnType<typeof createGetFilterListOptions>;
	getEnrichedProfile: ReturnType<typeof createGetEnrichedProfile>;
}

export interface ExternalUserUseCaseDependencies {
	userRepository: UserRepository;
	cacheManager: UserCacheManager;
	cacheGateway: CacheGateway;
	externalUserAuthority: ExternalUserAuthority;
	clock: Clock;
	verificationWindowHours: number;
	resolveUserByPhoneLogger: Logger;
	updateExternalUserLogger: Logger;
	updateExternalInviteStatusLogger: Logger;
}

export function createExternalUserUseCases(
	dependencies: ExternalUserUseCaseDependencies,
): ExternalUserUseCases {
	return {
		resolveUserByPhone: createResolveUserByPhone({
			userRepository: dependencies.userRepository,
			cacheManager: dependencies.cacheManager,
			externalUserAuthority: dependencies.externalUserAuthority,
			clock: dependencies.clock,
			verificationWindowHours: dependencies.verificationWindowHours,
			logger: dependencies.resolveUserByPhoneLogger,
		}),
		updateExternalUser: createUpdateExternalUser({
			externalUserAuthority: dependencies.externalUserAuthority,
			logger: dependencies.updateExternalUserLogger,
		}),
		updateExternalInviteStatus: createUpdateExternalInviteStatus({
			externalUserAuthority: dependencies.externalUserAuthority,
			logger: dependencies.updateExternalInviteStatusLogger,
		}),
		listExternalUsers: createListExternalUsers({
			externalUserAuthority: dependencies.externalUserAuthority,
		}),
		getFilterListOptions: createGetFilterListOptions({
			externalUserAuthority: dependencies.externalUserAuthority,
		}),
		getEnrichedProfile: createGetEnrichedProfile({
			externalUserAuthority: dependencies.externalUserAuthority,
			cacheGateway: dependencies.cacheGateway,
		}),
	};
}
