import type {
	ErrorNotificationContext,
	ErrorNotifier,
} from "../ports/error-notifier";

export function createNoopErrorNotifier(): ErrorNotifier {
	return {
		notify(_context: ErrorNotificationContext): void {
			// Intentionally no-op when error notifications are disabled/unconfigured.
		},
	};
}
