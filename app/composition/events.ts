import "server-only";

import {
	createEventsUseCases,
	type EventRsvpRepository,
	type EventsPort,
	type EventsUseCases,
	type EventViewLogRepository,
} from "@/modules/events";
import {
	type AttioEventsConfig,
	getAttioEventsConfig,
} from "@/modules/events/config";
import { createEventsPortAttio } from "@/modules/events/infrastructure/attio/events-port-attio";
import { createEventRsvpRepository } from "@/modules/events/infrastructure/drizzle/event-rsvp-repository-drizzle";
import { createEventViewLogRepository } from "@/modules/events/infrastructure/drizzle/event-view-log-repository-drizzle";
import { createEventsPortUnconfigured } from "@/modules/events/infrastructure/unconfigured/events-port-unconfigured";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { createCacheGateway } from "@/modules/kernel/infrastructure/cache";
import { getDefaultClock } from "./clock";
import { getObservability } from "./observability";
import { createCachedFactory } from "./shared/singleton";

export interface EventsUseCaseOverrides {
	eventsPort?: EventsPort;
	cacheGateway?: CacheGateway;
	attioEventsConfig?: AttioEventsConfig | null | undefined;
	clock?: Clock;
	eventRsvpRepository?: EventRsvpRepository;
	eventViewLogRepository?: EventViewLogRepository;
}

function resolveEventsPort(params: {
	overrides: EventsUseCaseOverrides;
	clock: Clock;
}): EventsPort {
	if (params.overrides.eventsPort) {
		return params.overrides.eventsPort;
	}

	const config =
		params.overrides.attioEventsConfig === undefined
			? getAttioEventsConfig()
			: params.overrides.attioEventsConfig;
	const observability = getObservability();

	if (config) {
		return createEventsPortAttio({
			apiKey: config.apiKey,
			eventsObjectId: config.eventsObjectId,
			clock: params.clock,
			logger: observability.createLogger("events.attio-port"),
		});
	}

	return createEventsPortUnconfigured({
		logger: observability.createLogger("events.unconfigured-port"),
	});
}

function createEventsUseCasesWithDefaults(
	overrides: EventsUseCaseOverrides = {},
): EventsUseCases {
	const clock = overrides.clock ?? getDefaultClock();
	const observability = getObservability();

	return createEventsUseCases({
		eventsPort: resolveEventsPort({ overrides, clock }),
		cacheGateway: overrides.cacheGateway ?? createCacheGateway(),
		eventRsvpRepository:
			overrides.eventRsvpRepository ??
			createEventRsvpRepository({
				logger: observability.createLogger("events.rsvp-repository"),
			}),
		eventViewLogRepository:
			overrides.eventViewLogRepository ??
			createEventViewLogRepository({
				logger: observability.createLogger("events.view-log-repository"),
			}),
	});
}

export const getEventsUseCases = createCachedFactory<
	EventsUseCases,
	EventsUseCaseOverrides
>(createEventsUseCasesWithDefaults);
