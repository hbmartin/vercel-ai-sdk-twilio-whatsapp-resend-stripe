import { describe, expect, it, vi } from "vitest";
import { createEventsPortUnconfigured } from "@/modules/events/infrastructure/unconfigured/events-port-unconfigured";
import { asUserId } from "@/modules/kernel/domain";

describe("createEventsPortUnconfigured", () => {
	it("returns an empty feed and logs a warning when listing events", async () => {
		const warn = vi.fn();
		const port = createEventsPortUnconfigured({
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn,
				error: vi.fn(),
			},
		});

		const feed = await port.listUpcomingEvents({ userId: asUserId("user-1") });

		expect(feed.events).toEqual([]);
		expect(feed.platform).toBe("Sovereign Community");
		expect(feed.section).toBe("Experiences");
		expect(warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "events.attio.unconfigured_list",
			}),
		);
	});

	it("returns not_found for RSVP and logs warning", async () => {
		const warn = vi.fn();
		const port = createEventsPortUnconfigured({
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn,
				error: vi.fn(),
			},
		});

		const result = await port.rsvpToEvent({
			userId: asUserId("user-1"),
			eventId: 55,
		});

		expect(result).toEqual({
			outcome: "not_found",
			eventId: 55,
		});
		expect(warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "events.attio.unconfigured_rsvp",
			}),
		);
	});
});
