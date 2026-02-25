import { ADMIN_PAGE_SIZE } from "@/modules/admin/domain";
import type { ExternalUserAuthorityUser } from "@/modules/external-users";

declare const ExternalUserIdentityBrand: unique symbol;

type ExternalUserIdentityValue =
	`${ExternalUserAuthorityUser["externalSource"]}::${ExternalUserAuthorityUser["externalRef"]}`;

export type ExternalUserIdentity = ExternalUserIdentityValue & {
	readonly [ExternalUserIdentityBrand]: typeof ExternalUserIdentityBrand;
};

export interface ListExternalUsersParams {
	search?: string;
	limit?: number;
	offset?: number;
	statusId?: string;
	statusAttributeSlug?: string;
}

export interface ResolvedListExternalUsersParams {
	search?: string;
	limit: number;
	offset: number;
	statusId?: string;
	statusAttributeSlug?: string;
}

export interface ListExternalUsersData {
	users: ExternalUserAuthorityUser[];
	invitedExternalRefs: ExternalUserIdentity[];
	hasMore: boolean;
	nextOffset: number;
	total?: number;
	isExternalAuthorityConfigured: boolean;
}

export function toExternalUserIdentity(user: {
	externalSource: ExternalUserAuthorityUser["externalSource"];
	externalRef: ExternalUserAuthorityUser["externalRef"];
}): ExternalUserIdentity {
	return `${user.externalSource}::${user.externalRef}` as ExternalUserIdentity;
}

export function resolveExternalUsersListParams(
	params: ListExternalUsersParams,
): ResolvedListExternalUsersParams {
	return {
		search: params.search,
		limit: params.limit ?? ADMIN_PAGE_SIZE,
		offset: params.offset ?? 0,
		statusId: params.statusId,
		statusAttributeSlug: params.statusAttributeSlug,
	};
}

export function createUnconfiguredExternalUsersData(): ListExternalUsersData {
	return {
		users: [],
		invitedExternalRefs: [],
		hasMore: false,
		nextOffset: 0,
		total: 0,
		isExternalAuthorityConfigured: false,
	};
}
