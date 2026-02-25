import type { Clock } from "@/modules/kernel/application/ports/clock";

const defaultClock: Clock = { now: () => new Date() };

/**
 * Generate a unique request ID.
 * Format: req_<timestamp_base36>_<random_base36>
 *
 * This function is safe to use in Edge Runtime as it has no Node.js dependencies.
 */
export function generateRequestId(clock: Clock = defaultClock): string {
	return `req_${clock.now().getTime().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}
