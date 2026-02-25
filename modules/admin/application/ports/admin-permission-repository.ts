import type { NormalizedEmail } from "@/modules/kernel";
import type { E164PhoneNumber, UserId } from "@/modules/kernel/domain";
import type {
	AdminPermissionAssignment,
	PermissionKey,
	PermissionScope,
} from "../../domain";

export interface GrantPermissionParams {
	userId: UserId;
	permissionKey: PermissionKey;
	scope: PermissionScope;
	grantedBy?: UserId | undefined;
}

export interface GrantPermissionResult {
	assignment: AdminPermissionAssignment;
	wasCreated: boolean;
}

export interface RevokePermissionParams {
	userId: UserId;
	permissionKey: PermissionKey;
	scope: PermissionScope;
	revokedBy?: UserId | undefined;
}

export type RevokeIfNotLastResult =
	| { outcome: "revoked" }
	| { outcome: "not_found" }
	| { outcome: "is_last_holder" };

export interface AdminUserPermissions {
	userId: UserId;
	email: NormalizedEmail;
	phone: E164PhoneNumber;
	permissions: AdminPermissionAssignment[];
}

export interface AdminPermissionRepository {
	listActivePermissionsByUser: (
		userId: UserId,
	) => Promise<AdminPermissionAssignment[]>;
	grantPermission: (
		params: GrantPermissionParams,
	) => Promise<GrantPermissionResult>;
	revokePermission: (params: RevokePermissionParams) => Promise<boolean>;
	revokeIfNotLastHolder: (
		params: RevokePermissionParams,
	) => Promise<RevokeIfNotLastResult>;
	listUsersWithActivePermissions: () => Promise<AdminUserPermissions[]>;
	countActiveHolders: (
		permissionKey: PermissionKey,
		scope: PermissionScope,
	) => Promise<number>;
	withTransaction: <T>(
		fn: (repo: AdminPermissionRepository) => Promise<T>,
	) => Promise<T>;
}
