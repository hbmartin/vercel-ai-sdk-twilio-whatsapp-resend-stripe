import type { UserId } from "@/modules/kernel/domain";
import type { User } from "@/modules/users";
import {
	CannotRevokeLastAccessManagerError,
	ExternalUserPermissionForbiddenError,
	isCriticalPermission,
	normalizeScope,
	PERMISSION_KEYS,
	type PermissionKey,
	type PermissionScopeParams,
} from "../../domain";
import type { AdminPermissionCacheManager } from "../cache/admin-permissions-cache-manager";
import type { AdminPermissionRepository } from "../ports/admin-permission-repository";
import type { AssertPermission } from "./assert-permission";

export namespace UpdateUserPermissions {
	export interface Params {
		actorUserId: UserId;
		targetUserId: UserId;
		toGrant: PermissionKey[];
		toRevoke: PermissionKey[];
		scope?: PermissionScopeParams;
	}

	export interface Result {
		granted: PermissionKey[];
		revoked: PermissionKey[];
	}
}

export interface UpdateUserPermissionsDependencies {
	permissionRepository: AdminPermissionRepository;
	cacheManager: AdminPermissionCacheManager;
	assertPermission: (params: AssertPermission.Params) => Promise<void>;
	getUserById: (params: { id: UserId }) => Promise<User | undefined>;
}

interface PermissionChangeSet {
	criticalRevokes: PermissionKey[];
	nonCriticalRevokes: PermissionKey[];
}

function splitRevokes(keys: PermissionKey[]): PermissionChangeSet {
	return {
		criticalRevokes: keys.filter(isCriticalPermission),
		nonCriticalRevokes: keys.filter((key) => !isCriticalPermission(key)),
	};
}

function shouldSkipPermissionUpdate(
	params: UpdateUserPermissions.Params,
): boolean {
	return params.toGrant.length === 0 && params.toRevoke.length === 0;
}

async function assertGrantTargetIsInternal(params: {
	toGrant: PermissionKey[];
	targetUserId: UserId;
	getUserById: UpdateUserPermissionsDependencies["getUserById"];
}) {
	if (params.toGrant.length === 0) {
		return;
	}

	const targetUser = await params.getUserById({ id: params.targetUserId });
	if (targetUser?.kind !== "internal") {
		throw new ExternalUserPermissionForbiddenError(params.targetUserId);
	}
}

async function applyCriticalRevokes(params: {
	repo: AdminPermissionRepository;
	targetUserId: UserId;
	actorUserId: UserId;
	scope: ReturnType<typeof normalizeScope>;
	criticalRevokes: PermissionKey[];
}): Promise<PermissionKey[]> {
	const revoked: PermissionKey[] = [];

	for (const permissionKey of params.criticalRevokes) {
		// biome-ignore lint/performance/noAwaitInLoops: sequential execution required within transaction for atomicity
		const revokeResult = await params.repo.revokeIfNotLastHolder({
			userId: params.targetUserId,
			permissionKey,
			scope: params.scope,
			revokedBy: params.actorUserId,
		});

		switch (revokeResult.outcome) {
			case "is_last_holder":
				throw new CannotRevokeLastAccessManagerError(
					permissionKey,
					params.scope,
				);
			case "revoked":
				revoked.push(permissionKey);
				break;
			case "not_found":
				break;
		}
	}

	return revoked;
}

async function applyGrants(params: {
	repo: AdminPermissionRepository;
	targetUserId: UserId;
	actorUserId: UserId;
	scope: ReturnType<typeof normalizeScope>;
	toGrant: PermissionKey[];
}): Promise<PermissionKey[]> {
	const granted: PermissionKey[] = [];

	for (const permissionKey of params.toGrant) {
		// biome-ignore lint/performance/noAwaitInLoops: sequential execution required within transaction for atomicity
		const grantResult = await params.repo.grantPermission({
			userId: params.targetUserId,
			permissionKey,
			scope: params.scope,
			grantedBy: params.actorUserId,
		});
		if (grantResult.wasCreated) {
			granted.push(permissionKey);
		}
	}

	return granted;
}

async function applyNonCriticalRevokes(params: {
	repo: AdminPermissionRepository;
	targetUserId: UserId;
	actorUserId: UserId;
	scope: ReturnType<typeof normalizeScope>;
	nonCriticalRevokes: PermissionKey[];
}): Promise<PermissionKey[]> {
	const revoked: PermissionKey[] = [];

	for (const permissionKey of params.nonCriticalRevokes) {
		// biome-ignore lint/performance/noAwaitInLoops: sequential execution required within transaction for atomicity
		const wasRevoked = await params.repo.revokePermission({
			userId: params.targetUserId,
			permissionKey,
			scope: params.scope,
			revokedBy: params.actorUserId,
		});
		if (wasRevoked) {
			revoked.push(permissionKey);
		}
	}

	return revoked;
}

async function runPermissionUpdateTransaction(params: {
	repo: AdminPermissionRepository;
	targetUserId: UserId;
	actorUserId: UserId;
	scope: ReturnType<typeof normalizeScope>;
	toGrant: PermissionKey[];
	changeSet: PermissionChangeSet;
}): Promise<UpdateUserPermissions.Result> {
	const revokedCritical = await applyCriticalRevokes({
		repo: params.repo,
		targetUserId: params.targetUserId,
		actorUserId: params.actorUserId,
		scope: params.scope,
		criticalRevokes: params.changeSet.criticalRevokes,
	});
	const granted = await applyGrants({
		repo: params.repo,
		targetUserId: params.targetUserId,
		actorUserId: params.actorUserId,
		scope: params.scope,
		toGrant: params.toGrant,
	});
	const revokedNonCritical = await applyNonCriticalRevokes({
		repo: params.repo,
		targetUserId: params.targetUserId,
		actorUserId: params.actorUserId,
		scope: params.scope,
		nonCriticalRevokes: params.changeSet.nonCriticalRevokes,
	});

	return { granted, revoked: [...revokedCritical, ...revokedNonCritical] };
}

export function createUpdateUserPermissions(
	dependencies: UpdateUserPermissionsDependencies,
) {
	return async function updateUserPermissions(
		params: UpdateUserPermissions.Params,
	): Promise<UpdateUserPermissions.Result> {
		const scope = normalizeScope(params.scope);

		await dependencies.assertPermission({
			actorUserId: params.actorUserId,
			permissionKey: PERMISSION_KEYS.ACCESS_WRITE,
			scope,
		});

		await assertGrantTargetIsInternal({
			toGrant: params.toGrant,
			targetUserId: params.targetUserId,
			getUserById: dependencies.getUserById,
		});

		if (shouldSkipPermissionUpdate(params)) {
			return { granted: [], revoked: [] };
		}

		const changeSet = splitRevokes(params.toRevoke);
		const result = await dependencies.permissionRepository.withTransaction(
			async (repo) =>
				runPermissionUpdateTransaction({
					repo,
					targetUserId: params.targetUserId,
					actorUserId: params.actorUserId,
					scope,
					toGrant: params.toGrant,
					changeSet,
				}),
		);

		if (result.granted.length > 0 || result.revoked.length > 0) {
			await dependencies.cacheManager.invalidateUserPermissions(
				params.targetUserId,
			);
		}

		return result;
	};
}
