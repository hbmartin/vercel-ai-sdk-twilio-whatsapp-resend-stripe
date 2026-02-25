import type { UserId } from "@/modules/kernel/domain";
import type {
	Event,
	RsvpToEventResult,
	UpcomingEventsFeed,
} from "../../domain";

export interface ListUpcomingEventsParams {
	userId: UserId;
}

export interface RsvpToEventParams {
	userId: UserId;
	eventId: number;
}

export interface EventsPort {
	listUpcomingEvents: (
		params: ListUpcomingEventsParams,
	) => Promise<UpcomingEventsFeed>;
	rsvpToEvent: (params: RsvpToEventParams) => Promise<RsvpToEventResult>;
	listAllEvents: () => Promise<Event[]>;
}
