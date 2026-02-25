import { describe, expect, it, vi } from "vitest";
import { createListUpcomingEventsTool } from "@/modules/ai/tools/list-upcoming-events";
import {
	asEventExternalRef,
	asEventExternalSource,
	type UpcomingEventsFeed,
} from "@/modules/events";
import { asUserId } from "@/modules/kernel/domain";

const feed: UpcomingEventsFeed = {
	platform: "Test Platform",
	section: "Test Section",
	description: "Test description",
	events: [
		{
			id: 1,
			externalSource: asEventExternalSource("attio"),
			externalRef: asEventExternalRef("attio-event-1"),
			title: "Event One",
			schedule: "scheduled",
			date: "2025-12-04",
			time: "19:00",
			datetime: "2025-12-04T19:00:00",
			venue: { name: "Venue A", city: "San Francisco", state: "CA" },
			guests: 10,
			status: "rsvp_available",
		},
		{
			id: 2,
			externalSource: asEventExternalSource("attio"),
			externalRef: asEventExternalRef("attio-event-2"),
			title: "Event Two",
			schedule: "scheduled",
			date: "2025-12-09",
			time: "14:00",
			datetime: "2025-12-09T14:00:00",
			venue: { name: "Venue B", city: "Miami", state: "FL" },
			guests: 50,
			status: "sold_out",
		},
	],
};

describe("createListUpcomingEventsTool", () => {
	it("calls listUpcomingEvents with userId", async () => {
		const listUpcomingEvents = vi.fn().mockResolvedValue(feed);
		const tool = createListUpcomingEventsTool({
			userId: asUserId("user-1"),
			listUpcomingEvents,
		});

		const result = await tool.execute({}, { toolCallId: "test" });

		expect(listUpcomingEvents).toHaveBeenCalledWith({
			userId: "user-1",
		});
		expect(result).toEqual(feed);
	});

	describe("toModelOutput", () => {
		const tool = createListUpcomingEventsTool({
			userId: asUserId("user-1"),
			listUpcomingEvents: vi.fn(),
		});

		it("formats multiple events as a list with count", () => {
			const result = tool.toModelOutput?.({
				output: feed,
				args: {},
			});

			expect(result).toEqual({
				type: "text",
				value: expect.stringContaining("Test Platform - Test Section"),
			});
			expect(result?.value).toContain("Test description");
			expect(result?.value).toContain("Upcoming Events (2):");
			expect(result?.value).toContain(
				"- [ID 1] Event One on 2025-12-04 at 19:00 in San Francisco, CA",
			);
			expect(result?.value).toContain(
				"- [ID 2] Event Two on 2025-12-09 at 14:00 in Miami, FL",
			);
		});

		it("formats single event correctly", () => {
			const result = tool.toModelOutput?.({
				output: {
					platform: "Platform",
					section: "Section",
					description: "Description",
					events: [
						{
							id: 1,
							externalSource: asEventExternalSource("attio"),
							externalRef: asEventExternalRef("attio-event-1"),
							title: "Solo Event",
							schedule: "scheduled",
							date: "2025-12-25",
							time: "18:00",
							datetime: "2025-12-25T18:00:00",
							venue: {
								name: "Holiday Hall",
								city: "New York",
								state: "NY",
							},
							guests: 100,
							status: "rsvp_available",
						},
					],
				},
				args: {},
			});

			expect(result?.value).toContain("Upcoming Events (1):");
			expect(result?.value).toContain(
				"- [ID 1] Solo Event on 2025-12-25 at 18:00 in New York, NY",
			);
		});

		it("handles empty events array", () => {
			const result = tool.toModelOutput?.({
				output: {
					platform: "Empty Platform",
					section: "Empty Section",
					description: "No events available",
					events: [],
				},
				args: {},
			});

			expect(result).toEqual({
				type: "text",
				value:
					"Empty Platform - Empty Section\nNo events available\n\nUpcoming Events (0):\n",
			});
		});

		it("includes all event details in summary line", () => {
			const result = tool.toModelOutput?.({
				output: {
					platform: "P",
					section: "S",
					description: "D",
					events: [
						{
							id: 99,
							externalSource: asEventExternalSource("attio"),
							externalRef: asEventExternalRef("attio-event-99"),
							title: "Full Details Event",
							schedule: "scheduled",
							date: "2026-01-15",
							time: "20:30",
							datetime: "2026-01-15T20:30:00",
							venue: {
								name: "Grand Ballroom",
								city: "Austin",
								state: "TX",
							},
							guests: 250,
							status: "waitlist",
						},
					],
				},
				args: {},
			});

			const expectedLine =
				"- [ID 99] Full Details Event on 2026-01-15 at 20:30 in Austin, TX";
			expect(result?.value).toContain(expectedLine);
		});

		it("falls back to TBD when event date is undefined", () => {
			const result = tool.toModelOutput?.({
				output: {
					platform: "P",
					section: "S",
					description: "D",
					events: [
						{
							id: 100,
							externalSource: asEventExternalSource("attio"),
							externalRef: asEventExternalRef("attio-event-100"),
							title: "Undated Event",
							schedule: "unscheduled",
							date: undefined,
							time: "20:30",
							datetime: undefined,
							venue: {
								name: "Grand Ballroom",
								city: "Austin",
								state: "TX",
							},
							guests: 250,
							status: "waitlist",
						},
					],
				},
				args: {},
			});

			expect(result?.value).toContain(
				"- [ID 100] Undated Event on TBD at 20:30 in Austin, TX",
			);
		});
	});
});
