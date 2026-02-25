import { describe, expect, it, vi } from "vitest";
import type { EventsPort } from "@/modules/events";
import {
	asEventExternalRef,
	asEventExternalSource,
	createRsvpToEvent,
} from "@/modules/events";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import { asUserId } from "@/modules/kernel/domain";

const userId = asUserId("user-1");

function createEvent() {
	return {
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
		status: "already_rsvped" as const,
	};
}

function createCacheGatewaySpy(): {
	cacheGateway: CacheGateway;
	deleteSpy: ReturnType<typeof vi.fn>;
} {
	const deleteSpy = vi.fn().mockResolvedValue(undefined);

	return {
		cacheGateway: {
			get: vi.fn().mockResolvedValue(null),
			set: vi.fn().mockResolvedValue(undefined),
			delete: deleteSpy,
		},
		deleteSpy,
	};
}

describe("createRsvpToEvent", () => {
	it("invalidates cache on success", async () => {
		const eventsPort: EventsPort = {
			listUpcomingEvents: vi.fn(),
			rsvpToEvent: vi.fn().mockResolvedValue({
				outcome: "success",
				event: createEvent(),
			}),
		};
		const { cacheGateway, deleteSpy } = createCacheGatewaySpy();

		const rsvpToEvent = createRsvpToEvent({ eventsPort, cacheGateway });
		const result = await rsvpToEvent({ userId, eventId: 1 });

		expect(result.outcome).toBe("success");
		expect(deleteSpy).toHaveBeenCalledTimes(1);
	});

	it("invalidates cache on already_rsvped", async () => {
		const eventsPort: EventsPort = {
			listUpcomingEvents: vi.fn(),
			rsvpToEvent: vi.fn().mockResolvedValue({
				outcome: "already_rsvped",
				event: createEvent(),
			}),
		};
		const { cacheGateway, deleteSpy } = createCacheGatewaySpy();

		const rsvpToEvent = createRsvpToEvent({ eventsPort, cacheGateway });
		const result = await rsvpToEvent({ userId, eventId: 1 });

		expect(result.outcome).toBe("already_rsvped");
		expect(deleteSpy).toHaveBeenCalledTimes(1);
	});

	it("invalidates cache on not_found", async () => {
		const eventsPort: EventsPort = {
			listUpcomingEvents: vi.fn(),
			rsvpToEvent: vi.fn().mockResolvedValue({
				outcome: "not_found",
				eventId: 999,
			}),
		};
		const { cacheGateway, deleteSpy } = createCacheGatewaySpy();

		const rsvpToEvent = createRsvpToEvent({ eventsPort, cacheGateway });
		const result = await rsvpToEvent({ userId, eventId: 999 });

		expect(result.outcome).toBe("not_found");
		expect(deleteSpy).toHaveBeenCalledTimes(1);
	});

	it("invalidates cache on not_open", async () => {
		const eventsPort: EventsPort = {
			listUpcomingEvents: vi.fn(),
			rsvpToEvent: vi.fn().mockResolvedValue({
				outcome: "not_open",
				eventId: 1,
			}),
		};
		const { cacheGateway, deleteSpy } = createCacheGatewaySpy();

		const rsvpToEvent = createRsvpToEvent({ eventsPort, cacheGateway });
		const result = await rsvpToEvent({ userId, eventId: 1 });

		expect(result.outcome).toBe("not_open");
		expect(deleteSpy).toHaveBeenCalledTimes(1);
	});
});
