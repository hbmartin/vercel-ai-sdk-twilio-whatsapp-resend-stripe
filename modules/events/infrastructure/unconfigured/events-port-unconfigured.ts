import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { EventsPort } from "../../application/ports/events-port";
import { upcomingEventsFeedSchema } from "../../domain";

const EVENTS_PLATFORM = "Sovereign Community";
const EVENTS_SECTION = "Experiences";
const EVENTS_DESCRIPTION =
	"Upcoming events synced from Attio records for sovereign community operations.";

export interface CreateEventsPortUnconfiguredDependencies {
	logger?: Logger;
}

export function createEventsPortUnconfigured(
	dependencies: CreateEventsPortUnconfiguredDependencies = {},
): EventsPort {
	const logger =
		dependencies.logger ?? createLogger("events.unconfigured-port");

	return {
		listUpcomingEvents() {
			logger.warn({
				event: "events.attio.unconfigured_list",
				details: {
					reason: "missing_attio_configuration",
				},
			});

			return Promise.resolve(
				upcomingEventsFeedSchema.parse({
					platform: EVENTS_PLATFORM,
					section: EVENTS_SECTION,
					description: EVENTS_DESCRIPTION,
					events: [],
				}),
			);
		},
		rsvpToEvent(params) {
			logger.warn({
				event: "events.attio.unconfigured_rsvp",
				details: {
					eventId: params.eventId,
					userId: params.userId,
				},
			});
			return Promise.resolve({
				outcome: "not_found",
				eventId: params.eventId,
			});
		},
		listAllEvents() {
			logger.warn({
				event: "events.attio.unconfigured_list_all",
				details: {
					reason: "missing_attio_configuration",
				},
			});
			return Promise.resolve([]);
		},
	};
}
