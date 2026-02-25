import { tool } from "ai";
import { z } from "zod";
import type { EventsPort } from "@/modules/events";
import type { UserId } from "@/modules/kernel/domain";

interface CreateListUpcomingEventsToolDependencies {
	userId: UserId;
	listUpcomingEvents: EventsPort["listUpcomingEvents"];
}

export function createListUpcomingEventsTool(
	dependencies: CreateListUpcomingEventsToolDependencies,
) {
	return tool({
		description: "List all upcoming events with schedule, venue.",
		inputSchema: z.object({}),
		execute: () =>
			dependencies.listUpcomingEvents({
				userId: dependencies.userId,
			}),
		// Provide a concise summary to the model instead of the full event payload.
		// The full data is still available in the UI for rendering event cards.
		toModelOutput: ({ output }) => {
			const eventSummaries = output.events
				.map(
					(event) =>
						`- [ID ${event.id}] ${event.title} on ${event.date ?? "TBD"} at ${event.time} in ${event.venue.city}, ${event.venue.state}`,
				)
				.join("\n");

			return {
				type: "text" as const,
				value: `${output.platform} - ${output.section}\n${output.description}\n\nUpcoming Events (${output.events.length}):\n${eventSummaries}`,
			};
		},
	});
}
