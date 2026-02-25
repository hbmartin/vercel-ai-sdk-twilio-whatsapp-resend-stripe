import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { DeliveryStatus, MessageSid } from "@/modules/kernel/domain";
import type { WebhookLogRepository } from "@/modules/webhooks";
import { shouldTransition } from "../../domain";

export namespace UpdateDeliveryStatus {
	export interface Params {
		messageSid: MessageSid;
		deliveryStatus: DeliveryStatus;
	}

	export type Result =
		| { outcome: "updated"; previousStatus: DeliveryStatus | null }
		| { outcome: "skipped"; reason: "not_allowed" }
		| { outcome: "not_updated"; reason: "conflict_or_missing" };
}

export interface UpdateDeliveryStatusDependencies {
	webhookLogRepository: WebhookLogRepository;
	clock: Clock;
}

export function createUpdateDeliveryStatus(
	dependencies: UpdateDeliveryStatusDependencies,
) {
	return async function updateDeliveryStatus(
		params: UpdateDeliveryStatus.Params,
	): Promise<UpdateDeliveryStatus.Result> {
		const currentStatus =
			await dependencies.webhookLogRepository.getDeliveryStatus(
				params.messageSid,
			);

		if (!shouldTransition(currentStatus ?? undefined, params.deliveryStatus)) {
			return { outcome: "skipped", reason: "not_allowed" };
		}

		const updated =
			await dependencies.webhookLogRepository.updateDeliveryStatus({
				messageSid: params.messageSid,
				deliveryStatus: params.deliveryStatus,
				deliveryStatusUpdatedAt: dependencies.clock.now(),
				expectedStatus: currentStatus,
			});

		if (!updated) {
			return { outcome: "not_updated", reason: "conflict_or_missing" };
		}

		return {
			outcome: "updated",
			previousStatus: currentStatus,
		};
	};
}
