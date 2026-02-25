import { describe, expect, it, vi } from "vitest";
import { createRsvpToEventTool } from "@/modules/ai/tools/rsvp-to-event";
import { asEventExternalRef, asEventExternalSource } from "@/modules/events";
import { asUserId } from "@/modules/kernel/domain";

const userId = asUserId("user-1");

const makeEvent = (overrides: Record<string, unknown> = {}) => ({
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
	...overrides,
});

describe("createRsvpToEventTool", () => {
	describe("execute", () => {
		it("calls rsvpToEvent with eventId and userId", async () => {
			const rsvpToEvent = vi.fn().mockResolvedValue({
				outcome: "success",
				event: makeEvent({ id: 7, title: "Tech Leaders Dinner" }),
			});

			const tool = createRsvpToEventTool({ userId, rsvpToEvent });
			const result = await tool.execute({ eventId: 7 }, { toolCallId: "test" });

			expect(rsvpToEvent).toHaveBeenCalledWith({
				userId: "user-1",
				eventId: 7,
			});
			expect(result.outcome).toBe("success");
		});

		it("rejects non-positive eventId", () => {
			const tool = createRsvpToEventTool({
				userId,
				rsvpToEvent: vi.fn(),
			});

			const result = tool.inputSchema.safeParse({ eventId: -1 });
			expect(result.success).toBe(false);
		});

		it("rejects non-integer eventId", () => {
			const tool = createRsvpToEventTool({
				userId,
				rsvpToEvent: vi.fn(),
			});

			const result = tool.inputSchema.safeParse({ eventId: 1.5 });
			expect(result.success).toBe(false);
		});

		it("rejects missing eventId", () => {
			const tool = createRsvpToEventTool({
				userId,
				rsvpToEvent: vi.fn(),
			});

			const result = tool.inputSchema.safeParse({});
			expect(result.success).toBe(false);
		});
	});

	describe("toModelOutput", () => {
		const tool = createRsvpToEventTool({
			userId,
			rsvpToEvent: vi.fn(),
		});

		it("formats success output", () => {
			const summary = tool.toModelOutput?.({
				args: { eventId: 1 },
				output: {
					outcome: "success",
					event: makeEvent({ title: "Founder Dinner" }),
				},
			});

			expect(summary).toEqual({
				type: "text",
				value: "You're confirmed for Founder Dinner.",
			});
		});

		it("formats already_rsvped output", () => {
			const summary = tool.toModelOutput?.({
				args: { eventId: 1 },
				output: {
					outcome: "already_rsvped",
					event: makeEvent({ title: "Founder Dinner" }),
				},
			});

			expect(summary).toEqual({
				type: "text",
				value: "You're already RSVP'd for Founder Dinner.",
			});
		});

		it("formats not_found output", () => {
			const summary = tool.toModelOutput?.({
				args: { eventId: 404 },
				output: {
					outcome: "not_found",
					eventId: 404,
				},
			});

			expect(summary).toEqual({
				type: "text",
				value:
					"I couldn't find that event. I can share the current event list again.",
			});
		});

		it("formats not_open output", () => {
			const summary = tool.toModelOutput?.({
				args: { eventId: 1 },
				output: {
					outcome: "not_open",
					event: makeEvent({ title: "Exclusive Gala", status: "sold_out" }),
				},
			});

			expect(summary).toEqual({
				type: "text",
				value: "Exclusive Gala is not open for RSVP (sold_out).",
			});
		});
	});
});
