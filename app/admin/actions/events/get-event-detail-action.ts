"use server";

import { getEventsUseCases } from "@/app/composition/events";
import { PERMISSION_KEYS } from "@/modules/admin";
import type {
	AdminEventDetail,
	EventExternalRef,
	EventExternalSource,
} from "@/modules/events";
import { type ActionResult, withAdminAction } from "../auth-utils";

const eventsUseCases = getEventsUseCases();

export type GetEventDetailActionResult = ActionResult<{
	detail: AdminEventDetail;
}>;

export async function getEventDetailAction(params: {
	eventExternalSource: EventExternalSource;
	eventExternalRef: EventExternalRef;
}): Promise<GetEventDetailActionResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.EVENTS_READ,
			fallbackError: "Failed to load event detail",
		},
		async () => {
			const detail = await eventsUseCases.getAdminEventDetail({
				eventExternalSource: params.eventExternalSource,
				eventExternalRef: params.eventExternalRef,
			});
			return { detail };
		},
	);
}
