import { createLogger } from "@/modules/kernel/observability";
import type { NotificationGateway } from "../../application/ports/notification-gateway";

const logger = createLogger("notifications.noop");

export function createNotificationGatewayNoop(): NotificationGateway {
	return {
		sendAdminAlert(): Promise<void> {
			logger.debug({
				event: "notifications.noop.skipped",
				details: { reason: "Pushover not configured" },
			});
			return Promise.resolve();
		},
	};
}
