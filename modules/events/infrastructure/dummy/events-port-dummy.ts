import type { UserId } from "@/modules/kernel/domain";
import type { EventsPort } from "../../application/ports/events-port";
import {
	asEventExternalRef,
	asEventExternalSource,
	type Event,
	type RsvpToEventResult,
	type UpcomingEventsFeed,
	upcomingEventsFeedSchema,
} from "../../domain";

const baseFeed = upcomingEventsFeedSchema.parse({
	platform: "Sovereign Community",
	section: "Experiences",
	description:
		"Exclusive dinners and events curated for the sovereign community",
	events: [
		{
			id: 1,
			externalSource: asEventExternalSource("dummy"),
			externalRef: asEventExternalRef("dummy-event-1"),
			title: "Founders Dinner: Building in Public",
			schedule: "scheduled",
			date: "2025-12-04",
			time: "19:12",
			datetime: "2025-12-04T19:12:00",
			venue: {
				name: "The Modern Restaurant",
				city: "San Francisco",
				state: "CA",
			},
			guests: 8,
			status: "rsvp_available",
		},
		{
			id: 2,
			externalSource: asEventExternalSource("dummy"),
			externalRef: asEventExternalRef("dummy-event-2"),
			title: "Web3 Summit: The Future of Decentralization",
			schedule: "scheduled",
			date: "2025-12-09",
			time: "14:00",
			datetime: "2025-12-09T14:00:00",
			venue: {
				name: "Crypto Convention Center",
				city: "Miami",
				state: "FL",
			},
			guests: 150,
			status: "sold_out",
		},
		{
			id: 3,
			externalSource: asEventExternalSource("dummy"),
			externalRef: asEventExternalRef("dummy-event-3"),
			title: "Creative Minds Dinner",
			schedule: "scheduled",
			date: "2025-12-11",
			time: "20:13",
			datetime: "2025-12-11T20:13:00",
			venue: {
				name: "Atelier Fine Dining",
				city: "New York",
				state: "NY",
			},
			guests: 10,
			status: "rsvp_available",
		},
		{
			id: 4,
			externalSource: asEventExternalSource("dummy"),
			externalRef: asEventExternalRef("dummy-event-4"),
			title: "Wellness & Mindfulness Workshop",
			schedule: "scheduled",
			date: "2025-12-14",
			time: "10:00",
			datetime: "2025-12-14T10:00:00",
			venue: {
				name: "Zen Retreat Space",
				city: "San Francisco",
				state: "CA",
			},
			guests: 50,
			status: "waitlist",
		},
		{
			id: 5,
			externalSource: asEventExternalSource("dummy"),
			externalRef: asEventExternalRef("dummy-event-5"),
			title: "Investor Roundtable Dinner",
			schedule: "scheduled",
			date: "2025-12-17",
			time: "19:13",
			datetime: "2025-12-17T19:13:00",
			venue: {
				name: "The Capital Club",
				city: "San Francisco",
				state: "CA",
			},
			guests: 12,
			status: "rsvp_available",
		},
	],
});

function getRsvpSetByUser(
	rsvpByUser: Map<UserId, Set<number>>,
	userId: UserId,
): Set<number> {
	const existing = rsvpByUser.get(userId);
	if (existing) {
		return existing;
	}

	const created = new Set<number>();
	rsvpByUser.set(userId, created);
	return created;
}

function toUserScopedEvent(event: Event, rsvpSet: Set<number>): Event {
	if (rsvpSet.has(event.id) && event.status === "rsvp_available") {
		return { ...event, status: "already_rsvped" as const };
	}

	return event;
}

function findEventById(eventId: number): Event | undefined {
	return baseFeed.events.find((event) => event.id === eventId);
}

function toRsvpEvent(event: Event): Event {
	if (event.status === "rsvp_available") {
		return { ...event, status: "already_rsvped" as const };
	}

	return event;
}

function buildFeedForUser(params: {
	userId: UserId;
	rsvpByUser: Map<UserId, Set<number>>;
}): UpcomingEventsFeed {
	const rsvpSet = getRsvpSetByUser(params.rsvpByUser, params.userId);

	return upcomingEventsFeedSchema.parse({
		...baseFeed,
		events: baseFeed.events.map((event) => toUserScopedEvent(event, rsvpSet)),
	});
}

function buildRsvpResult(params: {
	userId: UserId;
	eventId: number;
	rsvpByUser: Map<UserId, Set<number>>;
}): RsvpToEventResult {
	const event = findEventById(params.eventId);
	if (!event) {
		return {
			outcome: "not_found",
			eventId: params.eventId,
		};
	}

	if (event.status !== "rsvp_available") {
		return {
			outcome: "not_open",
			event,
		};
	}

	const rsvpSet = getRsvpSetByUser(params.rsvpByUser, params.userId);
	if (rsvpSet.has(params.eventId)) {
		return {
			outcome: "already_rsvped",
			event: toRsvpEvent(event),
		};
	}

	rsvpSet.add(params.eventId);
	return {
		outcome: "success",
		event: toRsvpEvent(event),
	};
}

export function createEventsPortDummy(): EventsPort {
	const rsvpByUser = new Map<UserId, Set<number>>();

	return {
		listUpcomingEvents: (params) =>
			Promise.resolve(
				buildFeedForUser({
					userId: params.userId,
					rsvpByUser,
				}),
			),
		rsvpToEvent: (params) =>
			Promise.resolve(
				buildRsvpResult({
					userId: params.userId,
					eventId: params.eventId,
					rsvpByUser,
				}),
			),
		listAllEvents: () => Promise.resolve([...baseFeed.events]),
	};
}
