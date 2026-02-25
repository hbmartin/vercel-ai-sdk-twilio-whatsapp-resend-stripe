import { isProductionEnvironment } from "@/modules/kernel/config/environment";
import type {
	ErrorNotificationContext,
	ErrorNotifier,
} from "../ports/error-notifier";
import type { ErrorRateLimiter } from "./error-rate-limiter";

const PUSHOVER_API_URL = "https://api.pushover.net/1/messages.json";
const REQUEST_TIMEOUT_MS = 10_000;

export interface PushoverErrorNotifierDeps {
	pushoverToken: string;
	pushoverUserKey: string;
	rateLimiter: ErrorRateLimiter;
}

function formatMessage(
	context: ErrorNotificationContext,
	suppressedCount: number,
): string {
	const lines: string[] = [];

	lines.push(`Event: ${context.fields.event}`);

	if (context.fields.error) {
		lines.push(`Error: ${context.fields.error}`);
	}

	if (context.requestId) {
		lines.push(`Request: ${context.requestId}`);
	}

	if (context.userId) {
		lines.push(`User: ${context.userId}`);
	}

	if (context.chatId) {
		lines.push(`Chat: ${context.chatId}`);
	}

	if (suppressedCount > 0) {
		lines.push(`(+${suppressedCount} similar in window)`);
	}

	return lines.join("\n");
}

interface PushoverPayload {
	token: string;
	user: string;
	title: string;
	message: string;
}

async function sendPushover({
	token,
	user,
	title,
	message,
}: PushoverPayload): Promise<void> {
	if (!isProductionEnvironment) {
		return;
	}

	const controller = new AbortController();
	const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

	try {
		const body = new URLSearchParams({ token, user, title, message });

		const response = await fetch(PUSHOVER_API_URL, {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: body.toString(),
			signal: controller.signal,
		});

		if (!response.ok) {
			const errorText = await response.text();
			// eslint-disable-next-line no-console
			console.error(
				`[pushover-error-notifier] Pushover API error: ${response.status}`,
				errorText,
			);
		}
	} catch (error) {
		if (error instanceof Error && error.name === "AbortError") {
			// eslint-disable-next-line no-console
			console.error(
				`[pushover-error-notifier] Request timed out after ${REQUEST_TIMEOUT_MS}ms`,
			);
			return;
		}
		// eslint-disable-next-line no-console
		console.error("[pushover-error-notifier] Failed to send alert:", error);
	} finally {
		clearTimeout(timeoutId);
	}
}

export function createPushoverErrorNotifier(
	deps: PushoverErrorNotifierDeps,
): ErrorNotifier {
	return {
		notify(context: ErrorNotificationContext): void {
			const rateLimitKey = `${context.service}:${context.fields.event}`;
			const result = deps.rateLimiter.check(rateLimitKey);

			if (!result.allowed) {
				return;
			}

			const title = `Error: ${context.service}`;
			const message = formatMessage(context, result.suppressedCount);

			queueMicrotask(() => {
				sendPushover({
					token: deps.pushoverToken,
					user: deps.pushoverUserKey,
					title,
					message,
				}).catch((error) => {
					// eslint-disable-next-line no-console
					console.error(
						"[pushover-error-notifier] Unexpected send failure:",
						error,
					);
				});
			});
		},
	};
}
