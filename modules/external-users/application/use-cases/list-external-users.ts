import type {
	ExternalUserAuthority,
	ExternalUserAuthorityUser,
} from "../ports/external-user-authority";

const DEFAULT_PAGE_SIZE = 20;

export namespace ListExternalUsers {
	export interface Params {
		search?: string;
		limit?: number;
		offset?: number;
		statusId?: string;
		statusAttributeSlug?: string;
	}

	export interface Result {
		users: ExternalUserAuthorityUser[];
		hasMore: boolean;
		nextOffset: number;
		total?: number;
	}
}

export interface ListExternalUsersDependencies {
	externalUserAuthority: ExternalUserAuthority;
}

function normalizeSearch(search: string | undefined): string | undefined {
	const trimmed = search?.trim();
	if (!trimmed) {
		return;
	}
	return trimmed.toLowerCase();
}

export function createListExternalUsers(
	dependencies: ListExternalUsersDependencies,
) {
	return async function listExternalUsers(
		params: ListExternalUsers.Params,
	): Promise<ListExternalUsers.Result> {
		const search = normalizeSearch(params.search);
		const offset = Math.max(0, params.offset ?? 0);
		const limit = Math.max(1, params.limit ?? DEFAULT_PAGE_SIZE);

		const shouldApplyStatusFilter = Boolean(
			params.statusId && params.statusAttributeSlug,
		);
		const result = await dependencies.externalUserAuthority.listUsers({
			...(search && { search }),
			offset,
			limit,
			...(shouldApplyStatusFilter && {
				statusId: params.statusId,
				statusAttributeSlug: params.statusAttributeSlug,
			}),
		});

		return {
			users: result.items,
			hasMore: result.hasMore,
			nextOffset: result.nextOffset,
			...(result.total !== undefined && { total: result.total }),
		};
	};
}
