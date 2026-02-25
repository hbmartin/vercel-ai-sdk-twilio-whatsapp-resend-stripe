import { generateUUID } from "@/lib/ids/uuid";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";

export function createDefaultClock(): Clock {
	return {
		now: () => new Date(),
	};
}

export function createDefaultIdGenerator(): IdGenerator {
	return {
		generate: generateUUID,
	};
}

let cachedDefaultClock: Clock | null = null;

export function getDefaultClock(): Clock {
	if (!cachedDefaultClock) {
		cachedDefaultClock = createDefaultClock();
	}
	return cachedDefaultClock;
}
