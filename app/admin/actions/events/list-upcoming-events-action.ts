"use server";

import { getEventsUseCases } from "@/app/composition/events";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { UpcomingEventsFeed } from "@/modules/events";
import type { UserId } from "@/modules/kernel/domain";
import { type ActionResult, withAdminAction } from "../auth-utils";

const eventsUseCases = getEventsUseCases();

export type ListUpcomingEventsActionResult = ActionResult<{
	feed: UpcomingEventsFeed;
}>;

export async function listUpcomingEventsAction(params: {
	userId: UserId;
}): Promise<ListUpcomingEventsActionResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.EVENTS_READ,
			fallbackError: "Failed to load events",
		},
		async () => {
			const feed = await eventsUseCases.listUpcomingEvents({
				userId: params.userId,
			});
			return { feed };
		},
	);
}
