import { cacheAside } from "@/modules/kernel/application/cache/cache-aside";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { ExternalRef } from "@/modules/users/domain";
import { enrichedProfileCachePolicy } from "../cache/enriched-profile-cache-policy";
import type {
	EnrichedExternalProfile,
	ExternalUserAuthority,
} from "../ports/external-user-authority";

export interface GetEnrichedProfileDependencies {
	externalUserAuthority: ExternalUserAuthority;
	cacheGateway: CacheGateway;
}

export interface GetEnrichedProfileParams {
	externalRef: ExternalRef;
}

export function createGetEnrichedProfile(
	dependencies: GetEnrichedProfileDependencies,
) {
	return function getEnrichedProfile(
		params: GetEnrichedProfileParams,
	): Promise<EnrichedExternalProfile | null> {
		return cacheAside({
			cacheGateway: dependencies.cacheGateway,
			policy: enrichedProfileCachePolicy,
			params: { externalRef: params.externalRef },
			loader: () =>
				dependencies.externalUserAuthority.getEnrichedProfile?.(params) ??
				Promise.resolve(null),
		});
	};
}
