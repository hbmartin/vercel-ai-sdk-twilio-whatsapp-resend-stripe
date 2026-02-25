import type { UserId } from "@/modules/kernel/domain";
import type {
	EventExternalRef,
	EventExternalSource,
	EventViewRecord,
} from "../../domain";

export interface LogViewEntry {
	userId: UserId;
	eventExternalSource: EventExternalSource;
	eventExternalRef: EventExternalRef;
}

export interface ListViewsByEventParams {
	eventExternalSource: EventExternalSource;
	eventExternalRef: EventExternalRef;
}

export interface EventViewLogRepository {
	logViews: (entries: LogViewEntry[]) => Promise<void>;
	listByEvent: (params: ListViewsByEventParams) => Promise<EventViewRecord[]>;
}
