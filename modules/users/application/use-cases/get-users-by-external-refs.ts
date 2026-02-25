import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import { createLogger } from "@/modules/kernel/observability";
import {
	type ExternalRef,
	type ExternalServiceId,
	type User,
	userSchema,
} from "../../domain";
import {
	type UserByExternalRefCacheValue,
	userByExternalRefCacheMissSchema,
	userByExternalRefCacheMissValue,
	userByExternalRefCachePolicy,
} from "../cache/user-by-external-ref-cache-policy";
import type { UserRepository } from "../ports/user-repository";

export namespace GetUsersByExternalRefs {
	export interface Params {
		externalSource: ExternalServiceId;
		externalRefs: ExternalRef[];
	}
}

export interface GetUsersByExternalRefsDependencies {
	userRepository: UserRepository;
	cacheGateway: CacheGateway;
}

interface CachedUserLookupResult {
	externalRef: ExternalRef;
	user: UserByExternalRefCacheValue | null;
}

interface PartitionedCachedUsers {
	usersByExternalRef: Map<ExternalRef, User>;
	knownMissingExternalRefs: Set<ExternalRef>;
}

const logger = createLogger("users.get_users_by_external_refs");

function dedupeExternalRefs(externalRefs: ExternalRef[]): ExternalRef[] {
	return [...new Set(externalRefs)];
}

async function loadCachedUsers(
	dependencies: GetUsersByExternalRefsDependencies,
	params: GetUsersByExternalRefs.Params,
	uniqueExternalRefs: ExternalRef[],
): Promise<CachedUserLookupResult[]> {
	return await Promise.all(
		uniqueExternalRefs.map(async (externalRef) => {
			try {
				const cachedUser = await dependencies.cacheGateway.get(
					userByExternalRefCachePolicy,
					{
						externalSource: params.externalSource,
						externalRef,
					},
				);
				return { externalRef, user: cachedUser };
			} catch {
				return { externalRef, user: null };
			}
		}),
	);
}

function partitionCachedUsers(
	cachedUsers: CachedUserLookupResult[],
): PartitionedCachedUsers {
	const usersByExternalRef = new Map<ExternalRef, User>();
	const knownMissingExternalRefs = new Set<ExternalRef>();

	for (const cached of cachedUsers) {
		if (cached.user === null) {
			continue;
		}
		if (userByExternalRefCacheMissSchema.safeParse(cached.user).success) {
			knownMissingExternalRefs.add(cached.externalRef);
			continue;
		}
		const userParse = userSchema.safeParse(cached.user);
		if (userParse.success) {
			usersByExternalRef.set(cached.externalRef, userParse.data);
		}
	}

	return { usersByExternalRef, knownMissingExternalRefs };
}

function resolveMissingExternalRefs(
	uniqueExternalRefs: ExternalRef[],
	partitioned: PartitionedCachedUsers,
): ExternalRef[] {
	return uniqueExternalRefs.filter(
		(externalRef) =>
			!(
				partitioned.usersByExternalRef.has(externalRef) ||
				partitioned.knownMissingExternalRefs.has(externalRef)
			),
	);
}

function mapLoadedUsersByExternalRef(
	loadedUsers: User[],
	externalSource: ExternalServiceId,
	usersByExternalRef: Map<ExternalRef, User>,
): Map<ExternalRef, User> {
	const loadedUsersByExternalRef = new Map<ExternalRef, User>();
	for (const user of loadedUsers) {
		if (user.kind !== "external" || user.externalSource !== externalSource) {
			continue;
		}
		usersByExternalRef.set(user.externalRef, user);
		loadedUsersByExternalRef.set(user.externalRef, user);
	}
	return loadedUsersByExternalRef;
}

async function cacheLoadedUsersAndMisses(
	dependencies: GetUsersByExternalRefsDependencies,
	params: GetUsersByExternalRefs.Params,
	missingExternalRefs: ExternalRef[],
	loadedUsersByExternalRef: Map<ExternalRef, User>,
): Promise<void> {
	await Promise.all(
		missingExternalRefs.map(async (externalRef) => {
			const resolvedUser =
				loadedUsersByExternalRef.get(externalRef) ??
				userByExternalRefCacheMissValue;

			try {
				await dependencies.cacheGateway.set(
					userByExternalRefCachePolicy,
					{
						externalSource: params.externalSource,
						externalRef,
					},
					resolvedUser,
				);
			} catch {
				// cache write failure is non-fatal
			}
		}),
	);
}

function logMissCacheRate(params: {
	externalSource: ExternalServiceId;
	requestedExternalRefCount: number;
	missCacheHitCount: number;
	dbLookupCount: number;
}): void {
	const missCacheObservations = params.missCacheHitCount + params.dbLookupCount;
	if (missCacheObservations <= 0) {
		return;
	}

	logger.info({
		event: "users.get_users_by_external_refs.miss_cache_rate",
		details: {
			externalSource: params.externalSource,
			requestedExternalRefCount: params.requestedExternalRefCount,
			missCacheHitCount: params.missCacheHitCount,
			dbLookupCount: params.dbLookupCount,
			missCacheHitRate: params.missCacheHitCount / missCacheObservations,
		},
	});
}

function resolveUsersByRequestOrder(
	uniqueExternalRefs: ExternalRef[],
	usersByExternalRef: Map<ExternalRef, User>,
): User[] {
	return uniqueExternalRefs.reduce<User[]>((resolvedUsers, externalRef) => {
		const user = usersByExternalRef.get(externalRef);
		if (user !== undefined) {
			resolvedUsers.push(user);
		}
		return resolvedUsers;
	}, []);
}

export function createGetUsersByExternalRefs(
	dependencies: GetUsersByExternalRefsDependencies,
) {
	return async function getUsersByExternalRefs(
		params: GetUsersByExternalRefs.Params,
	): Promise<User[]> {
		const uniqueExternalRefs = dedupeExternalRefs(params.externalRefs);
		if (uniqueExternalRefs.length === 0) {
			return [];
		}

		const cachedUsers = await loadCachedUsers(
			dependencies,
			params,
			uniqueExternalRefs,
		);
		const partitionedCachedUsers = partitionCachedUsers(cachedUsers);
		const missingExternalRefs = resolveMissingExternalRefs(
			uniqueExternalRefs,
			partitionedCachedUsers,
		);

		if (missingExternalRefs.length > 0) {
			const loadedUsers =
				await dependencies.userRepository.getUsersByExternalRefs(
					params.externalSource,
					missingExternalRefs,
				);
			const loadedUsersByExternalRef = mapLoadedUsersByExternalRef(
				loadedUsers,
				params.externalSource,
				partitionedCachedUsers.usersByExternalRef,
			);
			await cacheLoadedUsersAndMisses(
				dependencies,
				params,
				missingExternalRefs,
				loadedUsersByExternalRef,
			);
		}

		logMissCacheRate({
			externalSource: params.externalSource,
			requestedExternalRefCount: uniqueExternalRefs.length,
			missCacheHitCount: partitionedCachedUsers.knownMissingExternalRefs.size,
			dbLookupCount: missingExternalRefs.length,
		});

		return resolveUsersByRequestOrder(
			uniqueExternalRefs,
			partitionedCachedUsers.usersByExternalRef,
		);
	};
}
