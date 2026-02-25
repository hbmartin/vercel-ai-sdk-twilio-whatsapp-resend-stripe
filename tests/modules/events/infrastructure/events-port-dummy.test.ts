import { describe, expect, it } from "vitest";
import { createEventsPortDummy } from "@/modules/events/infrastructure/dummy/events-port-dummy";
import { asUserId } from "@/modules/kernel/domain";

const userA = asUserId("user-a");
const userB = asUserId("user-b");

describe("createEventsPortDummy", () => {
	it("lists seeded events", async () => {
		const port = createEventsPortDummy();

		const feed = await port.listUpcomingEvents({ userId: userA });

		expect(feed.platform).toBe("Sovereign Community");
		expect(feed.events.length).toBeGreaterThan(0);
	});

	it("returns success on first RSVP and marks event as already_rsvped", async () => {
		const port = createEventsPortDummy();

		const result = await port.rsvpToEvent({ userId: userA, eventId: 1 });
		expect(result.outcome).toBe("success");

		const feed = await port.listUpcomingEvents({ userId: userA });
		const event = feed.events.find((item) => item.id === 1);
		expect(event?.status).toBe("already_rsvped");
	});

	it("returns already_rsvped on duplicate RSVP", async () => {
		const port = createEventsPortDummy();

		await port.rsvpToEvent({ userId: userA, eventId: 1 });
		const result = await port.rsvpToEvent({ userId: userA, eventId: 1 });

		expect(result.outcome).toBe("already_rsvped");
	});

	it("does not leak RSVP state across users", async () => {
		const port = createEventsPortDummy();

		await port.rsvpToEvent({ userId: userA, eventId: 1 });
		const feedA = await port.listUpcomingEvents({ userId: userA });
		const feedB = await port.listUpcomingEvents({ userId: userB });

		expect(feedA.events.find((item) => item.id === 1)?.status).toBe(
			"already_rsvped",
		);
		expect(feedB.events.find((item) => item.id === 1)?.status).toBe(
			"rsvp_available",
		);
	});

	it("returns not_found for unknown event id", async () => {
		const port = createEventsPortDummy();

		const result = await port.rsvpToEvent({ userId: userA, eventId: 999 });

		expect(result).toEqual({ outcome: "not_found", eventId: 999 });
	});

	it("returns not_open when event cannot accept RSVP", async () => {
		const port = createEventsPortDummy();

		const result = await port.rsvpToEvent({ userId: userA, eventId: 2 });

		expect(result.outcome).toBe("not_open");
		if (result.outcome !== "not_open") {
			return;
		}
		expect(result.event.status).toBe("sold_out");
	});
});
