import type {
	AdminEventDetail,
	EventExternalRef,
	EventExternalSource,
} from "../../domain";
import type { EventRsvpRepository } from "../ports/event-rsvp-repository";
import type { EventViewLogRepository } from "../ports/event-view-log-repository";

export namespace GetAdminEventDetail {
	export interface Params {
		eventExternalSource: EventExternalSource;
		eventExternalRef: EventExternalRef;
	}
}

export interface GetAdminEventDetailDependencies {
	eventRsvpRepository: EventRsvpRepository;
	eventViewLogRepository: EventViewLogRepository;
}

export function createGetAdminEventDetail(
	dependencies: GetAdminEventDetailDependencies,
) {
	return async function getAdminEventDetail(
		params: GetAdminEventDetail.Params,
	): Promise<AdminEventDetail> {
		const [rsvps, views] = await Promise.all([
			dependencies.eventRsvpRepository.listByEvent({
				eventExternalSource: params.eventExternalSource,
				eventExternalRef: params.eventExternalRef,
			}),
			dependencies.eventViewLogRepository.listByEvent({
				eventExternalSource: params.eventExternalSource,
				eventExternalRef: params.eventExternalRef,
			}),
		]);

		return { rsvps, views };
	};
}
