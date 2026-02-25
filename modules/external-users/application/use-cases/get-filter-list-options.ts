import type {
	ExternalUserAuthority,
	FilterListOptions,
} from "../ports/external-user-authority";

export interface GetFilterListOptionsDependencies {
	externalUserAuthority: ExternalUserAuthority;
}

export function createGetFilterListOptions(
	dependencies: GetFilterListOptionsDependencies,
) {
	return async (): Promise<FilterListOptions | undefined> => {
		return await dependencies.externalUserAuthority.getFilterListOptions();
	};
}
