import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { WebhookLogRepository } from "@/modules/webhooks";

export namespace GetDeliveryStatusSummary {
	export interface Result {
		sent: number;
		delivered: number;
		failed: number;
		read: number;
	}
}

export interface GetDeliveryStatusSummaryDependencies {
	webhookLogRepository: WebhookLogRepository;
	clock: Clock;
}

export function createGetDeliveryStatusSummary(
	dependencies: GetDeliveryStatusSummaryDependencies,
) {
	return async function getDeliveryStatusSummary(): Promise<GetDeliveryStatusSummary.Result> {
		const now = dependencies.clock.now();
		const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
		const counts =
			await dependencies.webhookLogRepository.countByDeliveryStatus({ since });

		// These statuses must match TERMINAL_FAILURE_STATUSES in domain/delivery-status
		const failed =
			(counts.failed ?? 0) + (counts.undelivered ?? 0) + (counts.canceled ?? 0);

		return {
			sent: counts.sent ?? 0,
			delivered: counts.delivered ?? 0,
			failed,
			read: counts.read ?? 0,
		};
	};
}
