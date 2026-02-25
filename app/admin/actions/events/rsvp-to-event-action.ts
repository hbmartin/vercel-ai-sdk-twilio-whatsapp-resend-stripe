"use server";

import { z } from "zod";
import { getEventsUseCases } from "@/app/composition/events";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { RsvpToEventResult } from "@/modules/events";
import { asUserId } from "@/modules/kernel/domain";
import { type ActionResult, withAdminAction } from "../auth-utils";

const eventsUseCases = getEventsUseCases();

const rsvpToEventActionSchema = z.object({
	userId: z.string().min(1),
	eventId: z.number().int().positive(),
});

export type RsvpToEventActionResult = ActionResult<{
	result: RsvpToEventResult;
}>;

export async function rsvpToEventAction(params: {
	userId: string;
	eventId: number;
}): Promise<RsvpToEventActionResult> {
	const parsed = rsvpToEventActionSchema.safeParse(params);
	if (!parsed.success) {
		return {
			success: false,
			error: "Invalid RSVP params",
			code: "bad_request:validation",
		};
	}

	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.EVENTS_WRITE,
			fallbackError: "Failed to RSVP to event",
		},
		async () => {
			const result = await eventsUseCases.rsvpToEvent({
				userId: asUserId(parsed.data.userId),
				eventId: parsed.data.eventId,
			});

			return { result };
		},
	);
}
