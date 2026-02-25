import type { WebhookLogInput, WebhookLogRepository } from "@/modules/webhooks";
import { sourceLabel } from "../../domain";

export namespace SaveWebhookLog {
	export type Params = Omit<WebhookLogInput, "source">;
}

export interface SaveWebhookLogDependencies {
	webhookLogRepository: WebhookLogRepository;
}

export function createSaveWebhookLog(dependencies: SaveWebhookLogDependencies) {
	return async function saveWebhookLog(
		params: SaveWebhookLog.Params,
	): Promise<void> {
		await dependencies.webhookLogRepository.save({
			...params,
			source: sourceLabel,
		});
	};
}
