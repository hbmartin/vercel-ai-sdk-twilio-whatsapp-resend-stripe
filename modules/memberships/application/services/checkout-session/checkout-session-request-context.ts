import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { Logger } from "@/modules/kernel/observability";
import {
	createRequestContext,
	runWithContext,
} from "@/modules/kernel/observability";

type LoggerFields = Parameters<Logger["info"]>[0];

function withRequestId(fields: LoggerFields, requestId: string): LoggerFields {
	return { ...fields, requestId };
}

export function createRequestScopedLogger(
	logger: Logger,
	requestId?: string | undefined,
): Logger {
	if (!requestId) {
		return logger;
	}

	return {
		debug: (fields) => logger.debug(withRequestId(fields, requestId)),
		info: (fields) => logger.info(withRequestId(fields, requestId)),
		warn: (fields) => logger.warn(withRequestId(fields, requestId)),
		error: (fields) => logger.error(withRequestId(fields, requestId)),
	};
}

export function runWithCheckoutRequestContext<T>(params: {
	clock: Clock;
	requestId?: string | undefined;
	run: () => Promise<T>;
}): Promise<T> {
	if (!params.requestId) {
		return params.run();
	}

	const requestContext = createRequestContext({
		service: "memberships.create_checkout_session",
		requestId: params.requestId,
		startTime: params.clock.now().getTime(),
		clock: params.clock,
	});

	return runWithContext(requestContext, params.run);
}
