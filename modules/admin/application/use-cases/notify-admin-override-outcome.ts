import type { NormalizedEmail } from "@/modules/kernel";
import type { NotificationGateway } from "@/modules/notifications";
import type { AdminOverride } from "../../domain";

export namespace NotifyAdminOverrideOutcome {
	export interface Params {
		adminEmail?: NormalizedEmail | undefined;
		acquireResult?: AdminOverride.Acquire.Result | null;
		error?: string | undefined;
	}
}

export interface NotifyAdminOverrideOutcomeDependencies {
	notificationGateway: NotificationGateway;
}

export function createNotifyAdminOverrideOutcome(
	dependencies: NotifyAdminOverrideOutcomeDependencies,
) {
	const { notificationGateway } = dependencies;

	return async function notifyAdminOverrideOutcome(
		params: NotifyAdminOverrideOutcome.Params,
	): Promise<void> {
		const adminEmail = params.adminEmail ?? "Unknown admin";

		if (params.acquireResult?.acquired) {
			await notificationGateway.sendAdminAlert({
				title: "Admin Override Acquired",
				message: `${adminEmail} acquired chat override`,
			});
			return;
		}

		const failureReason = params.acquireResult
			? "held by another admin"
			: (params.error ?? "unknown error");

		await notificationGateway.sendAdminAlert({
			title: "Admin Override Failed",
			message: `Error: ${failureReason}`,
		});
	};
}
