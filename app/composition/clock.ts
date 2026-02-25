import "server-only";

import type { Clock } from "@/modules/kernel/application/ports/clock";
import { createDefaultClock } from "@/modules/kernel/infrastructure/default-ports";
import { createCachedFactory } from "./shared/singleton";

export const getDefaultClock = createCachedFactory<Clock, void>(() =>
	createDefaultClock(),
);
