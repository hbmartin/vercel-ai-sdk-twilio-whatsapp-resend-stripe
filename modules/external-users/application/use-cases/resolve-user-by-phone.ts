import { ExternalUserIdentityMismatchError } from "@/modules/external-users/domain";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { ExternalRef, ExternalUser, User } from "@/modules/users";
import type { UserCacheManager } from "@/modules/users/application/cache/user-cache-invalidator";
import type { UserRepository } from "@/modules/users/application/ports/user-repository";
import { isDuplicateUserError } from "@/modules/users/domain";
import type {
	ExternalUserAuthority,
	ExternalUserAuthorityUser,
} from "../ports/external-user-authority";

export namespace ResolveUserByPhone {
	export interface Params {
		phone: User["phone"];
	}
}

export interface ResolveUserByPhoneDependencies {
	userRepository: UserRepository;
	cacheManager: UserCacheManager;
	externalUserAuthority: ExternalUserAuthority;
	clock: Clock;
	verificationWindowHours: number;
	logger?: Logger;
}

type AuthorityResult =
	| { outcome: "authorized"; user: ExternalUserAuthorityUser }
	| { outcome: "unauthorized" }
	| { outcome: "unavailable"; error: unknown };

type AuthorizeFn = (params: {
	phone: User["phone"];
	externalRef?: ExternalRef | undefined;
}) => Promise<AuthorityResult>;

type ResolveDependencies = Pick<
	ResolveUserByPhoneDependencies,
	"userRepository" | "cacheManager" | "clock" | "verificationWindowHours"
>;

function isVerificationStale(params: {
	lastVerified: Date | null;
	now: Date;
	windowHours: number;
}): boolean {
	if (!params.lastVerified) {
		return true;
	}
	const windowMs = params.windowHours * 60 * 60 * 1000;
	return params.now.getTime() > params.lastVerified.getTime() + windowMs;
}

async function provisionExternalUser(params: {
	dependencies: ResolveDependencies & { logger: Logger };
	authorityUser: ExternalUserAuthorityUser;
}): Promise<User> {
	const now = params.dependencies.clock.now();
	try {
		const created = await params.dependencies.userRepository.create({
			kind: "external",
			email: params.authorityUser.email,
			name: params.authorityUser.name,
			phone: params.authorityUser.phone,
			externalSource: params.authorityUser.externalSource,
			externalRef: params.authorityUser.externalRef,
			lastExternalVerificationAt: now,
		});

		await params.dependencies.cacheManager.setUser(created);
		return created;
	} catch (error) {
		// Race recovery: duplicate on create means another process created the same user, so log + fetch by phone to keep idempotency and avoid partial state after cacheManager.setUser.
		if (isDuplicateUserError(error)) {
			params.dependencies.logger.info({
				event: "external_users.provision_race_resolved",
				details: { phone: params.authorityUser.phone },
			});
			const existing = await params.dependencies.userRepository.getByPhone(
				params.authorityUser.phone,
			);
			if (existing) {
				return existing;
			}
		}
		throw error;
	}
}

async function refreshExternalUser(params: {
	dependencies: ResolveDependencies;
	existing: ExternalUser;
	authorityUser: ExternalUserAuthorityUser;
	now: Date;
}): Promise<User | null> {
	const updateResult = await params.dependencies.userRepository.update({
		id: params.existing.id,
		name:
			params.authorityUser.name !== params.existing.name
				? params.authorityUser.name
				: undefined,
		email:
			params.authorityUser.email !== params.existing.email
				? params.authorityUser.email
				: undefined,
		phone:
			params.authorityUser.phone !== params.existing.phone
				? params.authorityUser.phone
				: undefined,
		lastExternalVerificationAt: params.now,
	});

	if (updateResult.outcome === "not_found") {
		return null;
	}

	await params.dependencies.cacheManager.invalidateUser(updateResult.previous);
	await params.dependencies.cacheManager.setUser(updateResult.updated);

	return updateResult.updated;
}

function assertMatchingExternalIdentity(
	existing: ExternalUser,
	authorityUser: ExternalUserAuthorityUser,
) {
	if (
		authorityUser.externalRef !== existing.externalRef ||
		authorityUser.externalSource !== existing.externalSource
	) {
		throw new ExternalUserIdentityMismatchError({
			userId: existing.id,
			expectedRef: existing.externalRef,
			actualRef: authorityUser.externalRef,
			expectedSource: existing.externalSource,
			actualSource: authorityUser.externalSource,
		});
	}
}

async function resolveUnknownPhone(params: {
	phone: User["phone"];
	authorize: AuthorizeFn;
	dependencies: ResolveDependencies;
	logger: Logger;
}): Promise<User | null> {
	const authResult = await params.authorize({ phone: params.phone });
	if (authResult.outcome !== "authorized") {
		return null;
	}
	return provisionExternalUser({
		dependencies: { ...params.dependencies, logger: params.logger },
		authorityUser: authResult.user,
	});
}

async function reverifyExternalUser(params: {
	existing: ExternalUser;
	authorize: AuthorizeFn;
	dependencies: ResolveDependencies;
	logger: Logger;
}): Promise<User | null> {
	const now = params.dependencies.clock.now();
	if (
		!isVerificationStale({
			lastVerified: params.existing.lastExternalVerificationAt,
			now,
			windowHours: params.dependencies.verificationWindowHours,
		})
	) {
		// Reverify window not reached; short-circuit and return existing without calling authorize/refreshExternalUser.
		return params.existing;
	}

	const authResult = await params.authorize({
		phone: params.existing.phone,
		externalRef: params.existing.externalRef,
	});

	if (authResult.outcome === "unavailable") {
		// Authority unavailable; keep existing and avoid state changes (no refreshExternalUser/provisionExternalUser).
		return params.existing;
	}

	if (authResult.outcome === "unauthorized") {
		// External identity no longer authorized; treat as not found and return null.
		return null;
	}

	// Authorized: assertMatchingExternalIdentity, then refreshExternalUser for updated data/state.
	assertMatchingExternalIdentity(params.existing, authResult.user);
	const refreshed = await refreshExternalUser({
		dependencies: params.dependencies,
		existing: params.existing,
		authorityUser: authResult.user,
		now,
	});

	if (refreshed === null) {
		// External user deleted during reverify; log and fall through to provisionExternalUser.
		params.logger.info({
			event: "external_users.deleted_during_reverify",
			details: {
				phone: params.existing.phone,
				externalRef: params.existing.externalRef,
			},
		});
		return provisionExternalUser({
			dependencies: { ...params.dependencies, logger: params.logger },
			authorityUser: authResult.user,
		});
	}

	return refreshed;
}

export function createResolveUserByPhone(
	dependencies: ResolveUserByPhoneDependencies,
) {
	const logger =
		dependencies.logger ?? createLogger("external-users.resolve-user-by-phone");

	const authorize = createAuthorityAuthorizer({
		externalUserAuthority: dependencies.externalUserAuthority,
		logger,
	});

	return async function resolveUserByPhone(
		params: ResolveUserByPhone.Params,
	): Promise<User | null> {
		const existing = await dependencies.userRepository.getByPhone(params.phone);

		if (!existing) {
			return resolveUnknownPhone({
				phone: params.phone,
				authorize,
				dependencies,
				logger,
			});
		}

		if (existing.kind !== "external") {
			return existing;
		}

		return reverifyExternalUser({
			existing,
			authorize,
			dependencies,
			logger,
		});
	};
}

function createAuthorityAuthorizer(params: {
	externalUserAuthority: ExternalUserAuthority;
	logger: Logger;
}) {
	return async function authorize(paramsInput: {
		phone: User["phone"];
		externalRef?: ExternalRef | undefined;
	}): Promise<AuthorityResult> {
		try {
			const result =
				await params.externalUserAuthority.authorizeAndGetUser(paramsInput);
			return result.outcome === "authorized"
				? { outcome: "authorized", user: result.user }
				: { outcome: "unauthorized" };
		} catch (error) {
			params.logger.error({
				event: "external_users.authority_unavailable",
				details: {
					phone: paramsInput.phone,
					externalRef: paramsInput.externalRef,
				},
				error: error instanceof Error ? error.message : String(error),
				exception: error instanceof Error ? error : undefined,
			});
			return { outcome: "unavailable", error };
		}
	};
}
