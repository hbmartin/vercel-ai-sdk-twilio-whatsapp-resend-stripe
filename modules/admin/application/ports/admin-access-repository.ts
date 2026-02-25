import type {
	ListUsersPaginatedParams,
	ListUsersPaginatedResult,
} from "@/modules/users";
import type { AdminUserPermissions } from "./admin-permission-repository";

export interface ListAccessUsersParams extends ListUsersPaginatedParams {}

export interface ListAccessUsersResult {
	users: ListUsersPaginatedResult;
	permissions: AdminUserPermissions[];
}

export interface AdminAccessRepository {
	listAccessUsers: (
		params: ListAccessUsersParams,
	) => Promise<ListAccessUsersResult>;
}
