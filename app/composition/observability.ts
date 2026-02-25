import "server-only";

import type { Clock } from "@/modules/kernel/application/ports/clock";
import { nodeEnv, vercelEnv } from "@/modules/kernel/config/environment";
import {
	type ErrorNotificationsConfig,
	getErrorNotificationsConfig,
} from "@/modules/kernel/observability/config/error-notifications";
import { createErrorNotifier } from "@/modules/kernel/observability/error-notification";
import {
	createObservability,
	type Observability,
} from "@/modules/kernel/observability/factory";
import type { ErrorNotifier } from "@/modules/kernel/observability/ports/error-notifier";
import { getDefaultClock } from "./clock";
import { createCachedFactory } from "./shared/singleton";

export interface ObservabilityOverrides {
	clock?: Clock;
	errorNotificationsConfig?: ErrorNotificationsConfig | undefined;
	errorNotifier?: ErrorNotifier;
}

function createObservabilityWithDefaults(
	overrides: ObservabilityOverrides = {},
): Observability {
	const clock = overrides.clock ?? getDefaultClock();
	const errorNotificationsConfig =
		overrides.errorNotificationsConfig ?? getErrorNotificationsConfig();

	const errorNotifier =
		overrides.errorNotifier ??
		createErrorNotifier({
			clock,
			config: errorNotificationsConfig,
		});

	return createObservability({
		errorNotifier,
		nodeEnv,
		vercelEnv,
	});
}

export const getObservability = createCachedFactory<
	Observability,
	ObservabilityOverrides
>(createObservabilityWithDefaults);
