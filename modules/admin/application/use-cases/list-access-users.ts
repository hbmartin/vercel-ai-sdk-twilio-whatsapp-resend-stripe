import type { UserId } from "@/modules/kernel/domain";
import { PERMISSION_KEYS, validatePaginationParams } from "../../domain";
import type {
	AdminAccessRepository,
	ListAccessUsersResult,
} from "../ports/admin-access-repository";
import type { createAssertPermission } from "./assert-permission";

export namespace ListAccessUsers {
	export interface Params {
		actorUserId: UserId;
		page: number;
		limit: number;
		search?: string | undefined;
	}
}

export interface ListAccessUsersDependencies {
	accessRepository: AdminAccessRepository;
	assertPermission: ReturnType<typeof createAssertPermission>;
}

export function createListAccessUsers(
	dependencies: ListAccessUsersDependencies,
): (params: ListAccessUsers.Params) => Promise<ListAccessUsersResult> {
	const { accessRepository, assertPermission } = dependencies;

	return async function listAccessUsers(
		params: ListAccessUsers.Params,
	): Promise<ListAccessUsersResult> {
		await assertPermission({
			actorUserId: params.actorUserId,
			permissionKey: PERMISSION_KEYS.ACCESS_READ,
			scope: { scopeType: "global" },
		});

		validatePaginationParams(params.page, params.limit);

		return accessRepository.listAccessUsers({
			page: params.page,
			limit: params.limit,
			...(params.search && { search: params.search }),
		});
	};
}
