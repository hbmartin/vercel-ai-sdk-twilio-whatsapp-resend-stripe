import { tool } from "ai";
import { z } from "zod";
import type { EventsPort } from "@/modules/events";
import type { UserId } from "@/modules/kernel/domain";

interface CreateRsvpToEventToolDependencies {
	userId: UserId;
	rsvpToEvent: EventsPort["rsvpToEvent"];
}

export function createRsvpToEventTool(
	dependencies: CreateRsvpToEventToolDependencies,
) {
	return tool({
		description: "RSVP to an event by event ID for the current user.",
		inputSchema: z.object({
			eventId: z.number().int().positive(),
		}),
		execute: (input) =>
			dependencies.rsvpToEvent({
				userId: dependencies.userId,
				eventId: input.eventId,
			}),
		toModelOutput: ({ output }) => {
			if (output.outcome === "success") {
				return {
					type: "text" as const,
					value: `You're confirmed for ${output.event.title}.`,
				};
			}

			if (output.outcome === "already_rsvped") {
				return {
					type: "text" as const,
					value: `You're already RSVP'd for ${output.event.title}.`,
				};
			}

			if (output.outcome === "not_found") {
				return {
					type: "text" as const,
					value:
						"I couldn't find that event. I can share the current event list again.",
				};
			}

			return {
				type: "text" as const,
				value: `${output.event.title} is not open for RSVP (${output.event.status}).`,
			};
		},
	});
}
