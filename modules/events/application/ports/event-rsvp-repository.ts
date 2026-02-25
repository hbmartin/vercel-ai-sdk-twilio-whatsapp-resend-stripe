import type { UserId } from "@/modules/kernel/domain";
import type {
	EventExternalRef,
	EventExternalSource,
	EventRsvpRecord,
} from "../../domain";

export interface RecordRsvpParams {
	userId: UserId;
	eventExternalSource: EventExternalSource;
	eventExternalRef: EventExternalRef;
}

export interface ListRsvpsByEventParams {
	eventExternalSource: EventExternalSource;
	eventExternalRef: EventExternalRef;
}

export interface EventRsvpRepository {
	recordRsvp: (params: RecordRsvpParams) => Promise<void>;
	countByEvent: () => Promise<Map<string, number>>;
	listByEvent: (params: ListRsvpsByEventParams) => Promise<EventRsvpRecord[]>;
}
