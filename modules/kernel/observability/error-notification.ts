import type { Clock } from "@/modules/kernel/application/ports/clock";
import {
	type ErrorNotificationsConfig,
	getErrorNotificationsConfig,
} from "./config/error-notifications";
import {
	createErrorRateLimiter,
	type ErrorRateLimiter,
} from "./infrastructure/error-rate-limiter";
import { createNoopErrorNotifier } from "./infrastructure/noop-error-notifier";
import {
	createPushoverErrorNotifier,
	type PushoverErrorNotifierDeps,
} from "./infrastructure/pushover-error-notifier";
import type { ErrorNotifier } from "./ports/error-notifier";

export interface CreateErrorNotifierDependencies {
	clock: Clock;
	config?: ErrorNotificationsConfig | undefined;
	createRateLimiter?: (
		config: { maxPerWindow: number; windowMs: number },
		clock: Clock,
	) => ErrorRateLimiter;
	createPushoverNotifier?: (deps: PushoverErrorNotifierDeps) => ErrorNotifier;
	createNoopNotifier?: () => ErrorNotifier;
}

export function createErrorNotifier(
	dependencies: CreateErrorNotifierDependencies,
): ErrorNotifier {
	const config = dependencies.config ?? getErrorNotificationsConfig();
	const createRateLimiter =
		dependencies.createRateLimiter ?? createErrorRateLimiter;
	const createPushoverNotifier =
		dependencies.createPushoverNotifier ?? createPushoverErrorNotifier;
	const createNoopNotifier =
		dependencies.createNoopNotifier ?? createNoopErrorNotifier;

	if (!(config.pushoverToken && config.pushoverUserKey)) {
		return createNoopNotifier();
	}

	const rateLimiter = createRateLimiter(
		{ maxPerWindow: config.rateLimitMax, windowMs: config.rateLimitWindowMs },
		dependencies.clock,
	);

	return createPushoverNotifier({
		pushoverToken: config.pushoverToken,
		pushoverUserKey: config.pushoverUserKey,
		rateLimiter,
	});
}
