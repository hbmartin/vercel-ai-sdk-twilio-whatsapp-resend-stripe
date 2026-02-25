import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { EventRsvpRepository } from "./application/ports/event-rsvp-repository";
import type { EventViewLogRepository } from "./application/ports/event-view-log-repository";
import type { EventsPort } from "./application/ports/events-port";
import { createGetAdminEventDetail } from "./application/use-cases/get-admin-event-detail";
import { createListAdminEvents } from "./application/use-cases/list-admin-events";
import { createListUpcomingEvents } from "./application/use-cases/list-upcoming-events";
import { createRsvpToEvent } from "./application/use-cases/rsvp-to-event";

export interface EventsUseCases {
	listUpcomingEvents: ReturnType<typeof createListUpcomingEvents>;
	rsvpToEvent: ReturnType<typeof createRsvpToEvent>;
	listAdminEvents: ReturnType<typeof createListAdminEvents>;
	getAdminEventDetail: ReturnType<typeof createGetAdminEventDetail>;
}

export interface EventsUseCaseDependencies {
	eventsPort: EventsPort;
	cacheGateway: CacheGateway;
	eventRsvpRepository: EventRsvpRepository;
	eventViewLogRepository: EventViewLogRepository;
}

export function createEventsUseCases(
	dependencies: EventsUseCaseDependencies,
): EventsUseCases {
	return {
		listUpcomingEvents: createListUpcomingEvents({
			eventsPort: dependencies.eventsPort,
			cacheGateway: dependencies.cacheGateway,
			eventViewLogRepository: dependencies.eventViewLogRepository,
		}),
		rsvpToEvent: createRsvpToEvent({
			eventsPort: dependencies.eventsPort,
			cacheGateway: dependencies.cacheGateway,
			eventRsvpRepository: dependencies.eventRsvpRepository,
		}),
		listAdminEvents: createListAdminEvents({
			eventsPort: dependencies.eventsPort,
			eventRsvpRepository: dependencies.eventRsvpRepository,
		}),
		getAdminEventDetail: createGetAdminEventDetail({
			eventRsvpRepository: dependencies.eventRsvpRepository,
			eventViewLogRepository: dependencies.eventViewLogRepository,
		}),
	};
}
