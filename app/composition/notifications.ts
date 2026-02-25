import "server-only";

import type { NotificationGateway } from "@/modules/notifications";
import type { PushoverConfig } from "@/modules/notifications/config";
import { getPushoverConfig } from "@/modules/notifications/config";
import { createNotificationGatewayNoop } from "@/modules/notifications/infrastructure/noop/notification-gateway-noop";
import { createNotificationGatewayPushover } from "@/modules/notifications/infrastructure/pushover/notification-gateway-pushover";
import { createCachedFactory } from "./shared/singleton";

export interface NotificationGatewayOverrides {
	notificationGateway?: NotificationGateway;
	pushoverConfig?: PushoverConfig | null | undefined;
}

function createNotificationGatewayWithDefaults(
	overrides: NotificationGatewayOverrides = {},
): NotificationGateway {
	if (overrides.notificationGateway) {
		return overrides.notificationGateway;
	}

	const pushoverConfig = overrides.pushoverConfig ?? getPushoverConfig();
	if (pushoverConfig) {
		return createNotificationGatewayPushover(pushoverConfig);
	}

	return createNotificationGatewayNoop();
}

export const getNotificationGateway = createCachedFactory<
	NotificationGateway,
	NotificationGatewayOverrides
>(createNotificationGatewayWithDefaults);
