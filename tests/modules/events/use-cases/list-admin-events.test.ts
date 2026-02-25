import { describe, expect, it, vi } from "vitest";
import type { EventsPort } from "@/modules/events";
import { asEventExternalRef, asEventExternalSource } from "@/modules/events";
import type { EventRsvpRepository } from "@/modules/events/application/ports/event-rsvp-repository";
import { createListAdminEvents } from "@/modules/events/application/use-cases/list-admin-events";

function createEvent(overrides: { ref: string; title: string }) {
	return {
		id: 1,
		externalSource: asEventExternalSource("attio"),
		externalRef: asEventExternalRef(overrides.ref),
		title: overrides.title,
		schedule: "scheduled" as const,
		date: "2026-03-01",
		time: "19:00",
		datetime: "2026-03-01T19:00:00",
		venue: { name: "Venue", city: "Austin", state: "TX" },
		guests: 20,
		status: "rsvp_available" as const,
	};
}

describe("createListAdminEvents", () => {
	it("combines events with RSVP counts", async () => {
		const event1 = createEvent({ ref: "event-1", title: "Event 1" });
		const event2 = createEvent({ ref: "event-2", title: "Event 2" });

		const eventsPort: EventsPort = {
			listUpcomingEvents: vi.fn(),
			rsvpToEvent: vi.fn(),
			listAllEvents: vi.fn().mockResolvedValue([event1, event2]),
		};

		const rsvpCounts = new Map<string, number>();
		rsvpCounts.set("attio:event-1", 5);

		const eventRsvpRepository: EventRsvpRepository = {
			recordRsvp: vi.fn(),
			countByEvent: vi.fn().mockResolvedValue(rsvpCounts),
			listByEvent: vi.fn(),
		};

		const listAdminEvents = createListAdminEvents({
			eventsPort,
			eventRsvpRepository,
		});

		const result = await listAdminEvents();

		expect(result).toHaveLength(2);
		expect(result[0].event).toEqual(event1);
		expect(result[0].rsvpCount).toBe(5);
		expect(result[1].event).toEqual(event2);
		expect(result[1].rsvpCount).toBe(0);
	});

	it("returns empty array when no events", async () => {
		const eventsPort: EventsPort = {
			listUpcomingEvents: vi.fn(),
			rsvpToEvent: vi.fn(),
			listAllEvents: vi.fn().mockResolvedValue([]),
		};

		const eventRsvpRepository: EventRsvpRepository = {
			recordRsvp: vi.fn(),
			countByEvent: vi.fn().mockResolvedValue(new Map()),
			listByEvent: vi.fn(),
		};

		const listAdminEvents = createListAdminEvents({
			eventsPort,
			eventRsvpRepository,
		});

		const result = await listAdminEvents();

		expect(result).toEqual([]);
	});
});
