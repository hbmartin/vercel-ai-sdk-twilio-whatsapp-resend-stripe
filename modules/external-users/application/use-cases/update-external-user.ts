import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	ExternalUserAuthority,
	ExternalUserAuthorityUser,
} from "../ports/external-user-authority";

export type UpdateExternalUserResult =
	| { outcome: "synced" }
	| { outcome: "failed"; error: string };

export interface UpdateExternalUserDependencies {
	externalUserAuthority: ExternalUserAuthority;
	logger?: Logger;
}

export function createUpdateExternalUser(
	dependencies: UpdateExternalUserDependencies,
) {
	const logger =
		dependencies.logger ?? createLogger("external-users.update-external-user");

	return async function updateExternalUser(
		params: ExternalUserAuthorityUser,
	): Promise<UpdateExternalUserResult> {
		try {
			await dependencies.externalUserAuthority.updateUser(params);
			return { outcome: "synced" };
		} catch (error) {
			const errorMessage =
				error instanceof Error ? error.message : String(error);
			// TODO: Future enhancement - enqueue for retry instead of silent failure
			// Consider: ExternalSyncQueueRepository.enqueue() + Vercel Workflow trigger
			logger.error({
				event: "external_users.update_failed",
				error: errorMessage,
				exception: error instanceof Error ? error : undefined,
				details: {
					externalRef: params.externalRef,
					externalSource: params.externalSource,
				},
			});
			return { outcome: "failed", error: errorMessage };
		}
	};
}
