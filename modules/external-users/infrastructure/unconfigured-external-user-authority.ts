import { ConfigurationError } from "@/modules/kernel/domain";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	ExternalUserAuthority,
	ExternalUserAuthorityUser,
	ExternalUserAuthorizationResult,
	FilterListOptions,
	ListUsersResult,
} from "../application/ports/external-user-authority";

export interface UnconfiguredExternalUserAuthorityDependencies {
	logger?: Logger;
}

export function createUnconfiguredExternalUserAuthority(
	dependencies: UnconfiguredExternalUserAuthorityDependencies = {},
): ExternalUserAuthority {
	const logger =
		dependencies.logger ??
		createLogger("external-users.unconfigured-authority");

	return {
		authorizeAndGetUser(): Promise<ExternalUserAuthorizationResult> {
			const error = new ConfigurationError(
				"External user authority is not configured",
			);
			logger.warn({
				event: "external_users.authority_unconfigured",
				error: error.message,
				exception: error,
			});
			return Promise.reject(error);
		},
		updateUser(params: ExternalUserAuthorityUser): Promise<void> {
			const error = new ConfigurationError(
				"External user authority is not configured",
			);
			logger.warn({
				event: "external_users.update_unconfigured",
				error: error.message,
				exception: error,
				details: {
					externalRef: params.externalRef,
					externalSource: params.externalSource,
				},
			});
			return Promise.reject(error);
		},
		updateInviteStatus(): Promise<void> {
			return Promise.resolve();
		},
		listUsers(): Promise<ListUsersResult> {
			const error = new ConfigurationError(
				"External user authority is not configured",
			);
			logger.warn({
				event: "external_users.list_unconfigured",
				error: error.message,
				exception: error,
			});
			return Promise.resolve({
				items: [],
				hasMore: false,
				nextOffset: 0,
				total: 0,
			});
		},
		getFilterListOptions(): Promise<FilterListOptions | undefined> {
			return Promise.resolve(undefined);
		},
	};
}
