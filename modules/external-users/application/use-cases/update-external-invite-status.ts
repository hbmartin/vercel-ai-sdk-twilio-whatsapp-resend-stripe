import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { ExternalRef, ExternalServiceId } from "@/modules/users";
import type { ExternalUserAuthority } from "../ports/external-user-authority";

export namespace UpdateExternalInviteStatus {
	export interface Params {
		externalRef?: ExternalRef | undefined;
		externalSource?: ExternalServiceId | undefined;
	}
}

export type UpdateExternalInviteStatusResult =
	| { outcome: "synced" }
	| { outcome: "skipped"; reason: "missing_external_ref" }
	| { outcome: "failed"; error: string };

export interface UpdateExternalInviteStatusDependencies {
	externalUserAuthority: ExternalUserAuthority;
	logger?: Logger;
}

export function createUpdateExternalInviteStatus(
	dependencies: UpdateExternalInviteStatusDependencies,
) {
	const logger =
		dependencies.logger ??
		createLogger("external-users.update-external-invite-status");

	return async function updateExternalInviteStatus(
		params: UpdateExternalInviteStatus.Params,
	): Promise<UpdateExternalInviteStatusResult> {
		if (!params.externalRef) {
			return { outcome: "skipped", reason: "missing_external_ref" };
		}

		try {
			await dependencies.externalUserAuthority.updateInviteStatus({
				externalRef: params.externalRef,
			});
			return { outcome: "synced" };
		} catch (error) {
			const errorMessage =
				error instanceof Error ? error.message : String(error);
			logger.error({
				event: "external_users.update_invite_status_failed",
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
