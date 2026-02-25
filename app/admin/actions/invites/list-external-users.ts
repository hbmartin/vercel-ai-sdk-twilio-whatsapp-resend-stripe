"use server";

import { getExternalUserUseCases } from "@/app/composition/external-users";
import { getUserUseCases } from "@/app/composition/users";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { ExternalUserAuthorityUser } from "@/modules/external-users";
import { getAttioExternalUserAuthorityConfig } from "@/modules/external-users/config/server";
import { type ActionResult, withAdminAction } from "../auth-utils";
import {
	createUnconfiguredExternalUsersData,
	type ExternalUserIdentity,
	type ListExternalUsersData,
	type ListExternalUsersParams,
	resolveExternalUsersListParams,
	toExternalUserIdentity,
} from "./list-external-users-helpers";
import { invitesActionLogger } from "./logger";

async function resolveInvitedExternalUserIdentities(
	users: ExternalUserAuthorityUser[],
): Promise<ExternalUserIdentity[]> {
	const userUseCases = getUserUseCases();
	const externalRefsBySource = new Map<
		ExternalUserAuthorityUser["externalSource"],
		Set<ExternalUserAuthorityUser["externalRef"]>
	>();
	for (const user of users) {
		const refsForSource =
			externalRefsBySource.get(user.externalSource) ?? new Set();
		refsForSource.add(user.externalRef);
		externalRefsBySource.set(user.externalSource, refsForSource);
	}

	const invitedExternalIdentitySet = new Set<ExternalUserIdentity>();
	const invitedUsersBySource = await Promise.all(
		[...externalRefsBySource].map(([externalSource, externalRefs]) =>
			userUseCases.getUsersByExternalRefs({
				externalSource,
				externalRefs: [...externalRefs],
			}),
		),
	);
	for (const invitedUsers of invitedUsersBySource) {
		for (const user of invitedUsers) {
			if (user.kind === "external") {
				invitedExternalIdentitySet.add(toExternalUserIdentity(user));
			}
		}
	}

	const uniqueUsers = [
		...new Map(
			users.map((user) => [toExternalUserIdentity(user), user]),
		).values(),
	];
	return uniqueUsers
		.filter((user) =>
			invitedExternalIdentitySet.has(toExternalUserIdentity(user)),
		)
		.map((user) => toExternalUserIdentity(user));
}

async function listConfiguredExternalUsers(
	params: ListExternalUsersParams,
): Promise<ListExternalUsersData> {
	const resolvedParams = resolveExternalUsersListParams(params);

	invitesActionLogger.info({
		event: "admin.external_users.list.started",
		details: {
			search: resolvedParams.search,
			limit: resolvedParams.limit,
			offset: resolvedParams.offset,
			statusId: resolvedParams.statusId,
			statusAttributeSlug: resolvedParams.statusAttributeSlug,
		},
	});

	const externalUserUseCases = getExternalUserUseCases();
	const result = await externalUserUseCases.listExternalUsers(resolvedParams);
	const invitedExternalUserIds = await resolveInvitedExternalUserIdentities(
		result.users,
	);

	invitesActionLogger.info({
		event: "admin.external_users.list.completed",
		details: {
			returned: result.users.length,
			invited: invitedExternalUserIds.length,
			hasMore: result.hasMore,
			total: result.total,
		},
	});

	return {
		users: result.users,
		invitedExternalRefs: invitedExternalUserIds,
		hasMore: result.hasMore,
		nextOffset: result.nextOffset,
		...(result.total !== undefined && { total: result.total }),
		isExternalAuthorityConfigured: true,
	};
}

export async function listExternalUsers(
	params: ListExternalUsersParams,
): Promise<ActionResult<ListExternalUsersData>> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INVITES_READ,
			fallbackError: "Failed to list external users",
		},
		async () => {
			if (getAttioExternalUserAuthorityConfig() === null) {
				invitesActionLogger.info({
					event: "admin.external_users.list.skipped",
					details: { reason: "external_authority_not_configured" },
				});
				return createUnconfiguredExternalUsersData();
			}

			return await listConfiguredExternalUsers(params);
		},
	);
}
