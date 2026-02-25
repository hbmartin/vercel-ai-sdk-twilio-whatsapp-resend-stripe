"use server";

import { getExternalUserUseCases } from "@/app/composition/external-users";
import { getUserUseCases } from "@/app/composition/users";
import { PERMISSION_KEYS } from "@/modules/admin";
import { createLogger } from "@/modules/kernel/observability";
import type { ExternalUser } from "@/modules/users/domain/user";
import { type ActionResult, withAdminAction } from "../auth-utils";
import type { UpdateUserParams, UpdateUserResult } from "./contracts";

const userUseCases = getUserUseCases();
const externalUserUseCases = getExternalUserUseCases();
const logger = createLogger("admin.actions.update-user");

async function syncExternalUser(
	user: ExternalUser,
): Promise<string | undefined> {
	try {
		const syncResult = await externalUserUseCases.updateExternalUser({
			name: user.name,
			email: user.email,
			phone: user.phone,
			externalRef: user.externalRef,
			externalSource: user.externalSource,
		});

		if (syncResult.outcome === "failed") {
			logger.warn({
				event: "admin.update_user.external_sync_failed",
				details: {
					userId: user.id,
					externalRef: user.externalRef,
					externalSource: user.externalSource,
					error: syncResult.error,
				},
			});
			// TODO: Implement retry queue using ExternalSyncQueueRepository + Vercel Workflow
			// See modules/external-users/application/use-cases/update-external-user.ts for sync logic
			return "User updated locally but failed to sync with external service. Manual re-sync may be required.";
		}
	} catch (error) {
		logger.warn({
			event: "admin.update_user.external_sync_error",
			details: {
				userId: user.id,
				externalRef: user.externalRef,
				externalSource: user.externalSource,
				error: error instanceof Error ? error.message : String(error),
			},
		});
		// TODO: Implement retry queue using ExternalSyncQueueRepository + Vercel Workflow
		// See modules/external-users/application/use-cases/update-external-user.ts for sync logic
		return "User updated locally but failed to sync with external service. Manual re-sync may be required.";
	}
	return undefined;
}

export async function updateUser(
	params: UpdateUserParams,
): Promise<ActionResult<UpdateUserResult>> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.USERS_WRITE,
			fallbackError: "Failed to update user",
		},
		async () => {
			const { user: updatedUser, externalFieldsChanged } =
				await userUseCases.updateUser({
					id: params.id,
					name: params.name,
					email: params.email,
					phone: params.phone,
					password: params.password,
				});

			let syncWarning: string | undefined;

			if (updatedUser.kind === "external" && externalFieldsChanged) {
				syncWarning = await syncExternalUser(updatedUser);
			}

			const result: UpdateUserResult = {
				user: { id: updatedUser.id, email: updatedUser.email },
				...(syncWarning === undefined ? {} : { syncWarning }),
			};

			return result;
		},
	);
}
