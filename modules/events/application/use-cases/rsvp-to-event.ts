import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { UserId } from "@/modules/kernel/domain";
import { createLogger } from "@/modules/kernel/observability";
import type { RsvpToEventResult } from "../../domain";
import { upcomingEventsCachePolicy } from "../cache/upcoming-events-cache-policy";
import type { EventRsvpRepository } from "../ports/event-rsvp-repository";
import type { EventsPort } from "../ports/events-port";

export namespace RsvpToEvent {
	export interface Params {
		userId: UserId;
		eventId: number;
	}
}

export interface RsvpToEventDependencies {
	eventsPort: EventsPort;
	cacheGateway: CacheGateway;
	eventRsvpRepository?: EventRsvpRepository;
}

export function createRsvpToEvent(dependencies: RsvpToEventDependencies) {
	const logger = createLogger("events.rsvp-to-event");

	return async function rsvpToEvent(
		params: RsvpToEvent.Params,
	): Promise<RsvpToEventResult> {
		const result = await dependencies.eventsPort.rsvpToEvent({
			userId: params.userId,
			eventId: params.eventId,
		});

		await dependencies.cacheGateway.delete(upcomingEventsCachePolicy, {
			userId: params.userId,
		});

		if (
			dependencies.eventRsvpRepository &&
			result.outcome === "success" &&
			"event" in result
		) {
			await dependencies.eventRsvpRepository
				.recordRsvp({
					userId: params.userId,
					eventExternalSource: result.event.externalSource,
					eventExternalRef: result.event.externalRef,
				})
				.catch((error) => {
					logger.error({
						event: "events.rsvp.record_persistence_failed",
						error: error instanceof Error ? error.message : String(error),
						exception: error instanceof Error ? error : undefined,
						details: {
							userId: params.userId,
							eventExternalSource: result.event.externalSource,
							eventExternalRef: result.event.externalRef,
						},
					});
				});
		}

		return result;
	};
}
