import { cacheAside } from "@/modules/kernel/application/cache/cache-aside";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { UserId } from "@/modules/kernel/domain";
import { InternalError } from "@/modules/kernel/domain/errors";
import type { UpcomingEventsFeed } from "../../domain";
import { upcomingEventsCachePolicy } from "../cache/upcoming-events-cache-policy";
import type { EventViewLogRepository } from "../ports/event-view-log-repository";
import type { EventsPort } from "../ports/events-port";

export namespace ListUpcomingEvents {
	export interface Params {
		userId: UserId;
	}
}

export interface ListUpcomingEventsDependencies {
	eventsPort: EventsPort;
	cacheGateway: CacheGateway;
	eventViewLogRepository: EventViewLogRepository;
}

export function createListUpcomingEvents(
	dependencies: ListUpcomingEventsDependencies,
) {
	return async function listUpcomingEvents(
		params: ListUpcomingEvents.Params,
	): Promise<UpcomingEventsFeed> {
		const result = await cacheAside({
			cacheGateway: dependencies.cacheGateway,
			policy: upcomingEventsCachePolicy,
			params: { userId: params.userId },
			loader: () =>
				dependencies.eventsPort.listUpcomingEvents({ userId: params.userId }),
		});

		if (!result) {
			throw new InternalError(
				"listUpcomingEvents: unexpected null from cacheAside",
			);
		}

		if (result.events.length > 0) {
			dependencies.eventViewLogRepository
				.logViews(
					result.events.map((event) => ({
						userId: params.userId,
						eventExternalSource: event.externalSource,
						eventExternalRef: event.externalRef,
					})),
				)
				.catch(() => {
					// fire-and-forget
				});
		}

		return result;
	};
}
