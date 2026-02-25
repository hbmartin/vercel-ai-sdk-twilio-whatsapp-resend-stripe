import type { UserKind } from "../../domain";
import type {
	ListUsersPaginatedResult,
	UserRepository,
} from "../ports/user-repository";

export namespace ListUsersPaginated {
	export interface Params {
		page: number;
		limit: number;
		search?: string;
		kind?: UserKind;
	}
}

export interface ListUsersPaginatedDependencies {
	userRepository: UserRepository;
}

export function createListUsersPaginated(
	dependencies: ListUsersPaginatedDependencies,
) {
	const { userRepository } = dependencies;

	return function listUsersPaginated(
		params: ListUsersPaginated.Params,
	): Promise<ListUsersPaginatedResult> {
		return userRepository.listPaginated({
			page: params.page,
			limit: params.limit,
			...(params.search && { search: params.search }),
			...(params.kind && { kind: params.kind }),
		});
	};
}
