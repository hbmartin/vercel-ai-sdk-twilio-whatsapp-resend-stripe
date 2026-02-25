import type { LogLevel } from "./types";

function getConsoleLogger(
	level: LogLevel,
): typeof console.log | typeof console.warn | typeof console.error {
	switch (level) {
		case "error":
			return console.error;
		case "warn":
			return console.warn;
		default:
			return console.log;
	}
}

export function logToConsole(
	service: string,
	level: LogLevel,
	enriched: object,
	originalEvent: string,
): void {
	const logger = getConsoleLogger(level);

	try {
		logger(`[${service}]`, enriched);
	} catch (loggingError) {
		console.error(`[${service}] logging failed`, {
			loggingError:
				loggingError instanceof Error
					? loggingError.message
					: String(loggingError),
			originalEvent,
		});
	}
}
