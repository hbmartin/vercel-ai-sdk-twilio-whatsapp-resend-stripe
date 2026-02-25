import type { AdminEventSummary } from "../../domain";
import type { EventRsvpRepository } from "../ports/event-rsvp-repository";
import type { EventsPort } from "../ports/events-port";

export interface ListAdminEventsDependencies {
	eventsPort: EventsPort;
	eventRsvpRepository: EventRsvpRepository;
}

export function createListAdminEvents(
	dependencies: ListAdminEventsDependencies,
) {
	return async function listAdminEvents(): Promise<AdminEventSummary[]> {
		const [events, rsvpCounts] = await Promise.all([
			dependencies.eventsPort.listAllEvents(),
			dependencies.eventRsvpRepository.countByEvent(),
		]);

		return events.map((event) => ({
			event,
			rsvpCount:
				rsvpCounts.get(`${event.externalSource}:${event.externalRef}`) ?? 0,
		}));
	};
}
