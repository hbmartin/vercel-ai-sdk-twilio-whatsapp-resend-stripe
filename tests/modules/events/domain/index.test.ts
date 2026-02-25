import { describe, expect, it } from "vitest";
import {
	asEventExternalRef,
	asEventExternalSource,
	eventSchema,
} from "@/modules/events/domain";

function createBaseEvent() {
	return {
		id: 1,
		externalSource: asEventExternalSource("attio"),
		externalRef: asEventExternalRef("attio-event-1"),
		title: "Test Event",
		time: "19:00",
		venue: {
			name: "Venue",
			city: "Austin",
			state: "TX",
		},
		status: "rsvp_available" as const,
	};
}

describe("eventSchema", () => {
	it("accepts scheduled events with date and datetime", () => {
		const parsed = eventSchema.parse({
			...createBaseEvent(),
			schedule: "scheduled",
			date: "2026-03-20",
			datetime: "2026-03-20T19:00:00",
		});

		expect(parsed.schedule).toBe("scheduled");
		expect(parsed.date).toBe("2026-03-20");
		expect(parsed.datetime).toBe("2026-03-20T19:00:00");
	});

	it("accepts unscheduled events when date and datetime are absent", () => {
		const parsed = eventSchema.parse({
			...createBaseEvent(),
			schedule: "unscheduled",
		});

		expect(parsed.schedule).toBe("unscheduled");
		expect(parsed.date).toBeUndefined();
		expect(parsed.datetime).toBeUndefined();
	});

	it("narrows scheduled events by discriminator", () => {
		const parsed = eventSchema.parse({
			...createBaseEvent(),
			schedule: "scheduled",
			date: "2026-03-20",
			datetime: "2026-03-20T19:00:00",
		});

		if (parsed.schedule === "scheduled") {
			const _date: string = parsed.date;
			const _datetime: string = parsed.datetime;
			expect(_date).toBe("2026-03-20");
			expect(_datetime).toBe("2026-03-20T19:00:00");
		} else {
			throw new Error("Expected scheduled event");
		}
	});

	it("rejects events without schedule discriminator", () => {
		expect(() =>
			eventSchema.parse({
				...createBaseEvent(),
				date: "2026-03-20",
				datetime: "2026-03-20T19:00:00",
			}),
		).toThrow();
	});

	it("rejects scheduled events with date but without datetime", () => {
		expect(() =>
			eventSchema.parse({
				...createBaseEvent(),
				schedule: "scheduled",
				date: "2026-03-20",
			}),
		).toThrow();
	});

	it("rejects scheduled events with datetime but without date", () => {
		expect(() =>
			eventSchema.parse({
				...createBaseEvent(),
				schedule: "scheduled",
				datetime: "2026-03-20T19:00:00",
			}),
		).toThrow();
	});
});
