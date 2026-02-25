import { describe, expect, it } from "vitest";
import {
	asEventExternalRef,
	asEventExternalSource,
	upcomingEventsCachePolicy,
	upcomingEventsFeedSchema,
} from "@/modules/events";
import { asUserId } from "@/modules/kernel/domain";

describe("upcomingEventsCachePolicy", () => {
	it("builds key with user id", () => {
		const key = upcomingEventsCachePolicy.buildKey({
			userId: asUserId("user-1"),
		});

		expect(key).toBe("events:upcoming:user-1");
	});

	it("uses 5 minute TTL", () => {
		expect(upcomingEventsCachePolicy.ttlSeconds).toBe(300);
	});

	it("validates cached values with upcoming events schema", () => {
		const valid = {
			platform: "Sovereign Community",
			section: "Experiences",
			description: "Curated events",
			events: [
				{
					id: 1,
					externalSource: asEventExternalSource("attio"),
					externalRef: asEventExternalRef("attio-event-1"),
					title: "Founder Dinner",
					schedule: "scheduled",
					date: "2026-01-01",
					time: "19:00",
					datetime: "2026-01-01T19:00:00",
					venue: { name: "Venue", city: "Austin", state: "TX" },
					guests: 20,
					status: "rsvp_available",
				},
			],
		};

		expect(upcomingEventsFeedSchema.safeParse(valid).success).toBe(true);
		expect(upcomingEventsCachePolicy.schema.safeParse(valid).success).toBe(
			true,
		);
	});

	it("caches only non-empty feeds", () => {
		const emptyFeed = {
			platform: "Sovereign Community",
			section: "Experiences",
			description: "Curated events",
			events: [],
		};
		const nonEmptyFeed = {
			...emptyFeed,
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

		expect(upcomingEventsCachePolicy.shouldCache?.(emptyFeed)).toBe(false);
		expect(upcomingEventsCachePolicy.shouldCache?.(nonEmptyFeed)).toBe(true);
	});
});
