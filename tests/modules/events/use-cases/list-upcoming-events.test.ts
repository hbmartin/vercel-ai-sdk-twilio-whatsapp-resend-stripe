import { describe, expect, it, vi } from "vitest";
import type { EventsPort } from "@/modules/events";
import {
	asEventExternalRef,
	asEventExternalSource,
	createListUpcomingEvents,
} from "@/modules/events";
import type { EventViewLogRepository } from "@/modules/events/application/ports/event-view-log-repository";
import { asUserId } from "@/modules/kernel/domain";
import { createInMemoryCacheGateway } from "@/tests/mocks/cache/in-memory-cache-gateway";

function createMockEventViewLogRepository(): EventViewLogRepository {
	return {
		logViews: vi.fn().mockResolvedValue(undefined),
		listByEvent: vi.fn().mockResolvedValue([]),
	};
}

const userId = asUserId("user-1");

function createFeed() {
	return {
		platform: "Sovereign Community",
		section: "Experiences",
		description: "Curated events",
		events: [
			{
				id: 1,
				externalSource: asEventExternalSource("attio"),
				externalRef: asEventExternalRef("attio-event-1"),
				title: "Founder Dinner",
				schedule: "scheduled" as const,
				date: "2026-01-01",
				time: "19:00",
				datetime: "2026-01-01T19:00:00",
				venue: { name: "Venue", city: "Austin", state: "TX" },
				guests: 20,
				status: "rsvp_available" as const,
			},
		],
	};
}

describe("createListUpcomingEvents", () => {
	it("returns feed from port", async () => {
		const feed = createFeed();
		const eventsPort: EventsPort = {
			listUpcomingEvents: vi.fn().mockResolvedValue(feed),
			rsvpToEvent: vi.fn(),
		};

		const listUpcomingEvents = createListUpcomingEvents({
			eventsPort,
			cacheGateway: createInMemoryCacheGateway(),
			eventViewLogRepository: createMockEventViewLogRepository(),
		});

		const result = await listUpcomingEvents({ userId });

		expect(result).toEqual(feed);
		expect(eventsPort.listUpcomingEvents).toHaveBeenCalledWith({ userId });
	});

	it("uses cache on repeated reads for same user", async () => {
		const feed = createFeed();
		const eventsPort: EventsPort = {
			listUpcomingEvents: vi.fn().mockResolvedValue(feed),
			rsvpToEvent: vi.fn(),
		};

		const listUpcomingEvents = createListUpcomingEvents({
			eventsPort,
			cacheGateway: createInMemoryCacheGateway(),
			eventViewLogRepository: createMockEventViewLogRepository(),
		});

		await listUpcomingEvents({ userId });
		await listUpcomingEvents({ userId });

		expect(eventsPort.listUpcomingEvents).toHaveBeenCalledTimes(1);
	});
});
