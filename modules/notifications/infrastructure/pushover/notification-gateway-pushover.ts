import { getErrorMessage } from "@/modules/kernel/domain";
import { createLogger } from "@/modules/kernel/observability";
import type { PushoverConfig } from "@/modules/notifications/config";
import type {
	AdminAlertParams,
	NotificationGateway,
} from "../../application/ports/notification-gateway";

const PUSHOVER_API_URL = "https://api.pushover.net/1/messages.json";

const logger = createLogger("notifications.pushover");

const REQUEST_TIMEOUT_MS = 10_000;

export function createNotificationGatewayPushover(
	config: PushoverConfig,
): NotificationGateway {
	return {
		async sendAdminAlert(params: AdminAlertParams): Promise<void> {
			const controller = new AbortController();
			const timeoutId = setTimeout(
				() => controller.abort(),
				REQUEST_TIMEOUT_MS,
			);

			try {
				const body = new URLSearchParams({
					token: config.token,
					user: config.user,
					title: params.title,
					message: params.message,
				});

				const response = await fetch(PUSHOVER_API_URL, {
					method: "POST",
					headers: {
						"Content-Type": "application/x-www-form-urlencoded",
					},
					body: body.toString(),
					signal: controller.signal,
				});

				if (!response.ok) {
					const errorText = await response.text();
					logger.error({
						event: "notifications.pushover.send_failed",
						error: `Pushover API error: ${response.status}`,
						details: { status: response.status, body: errorText },
					});
					return;
				}

				logger.info({
					event: "notifications.pushover.send_succeeded",
					details: { title: params.title },
				});
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
					logger.error({
						event: "notifications.pushover.send_timeout",
						error: `Request timed out after ${REQUEST_TIMEOUT_MS}ms`,
						details: { title: params.title },
					});
					return;
				}

				logger.error({
					event: "notifications.pushover.send_failed",
					error: getErrorMessage(error),
					exception: error,
					details: { title: params.title },
				});
			} finally {
				clearTimeout(timeoutId);
			}
		},
	};
}
