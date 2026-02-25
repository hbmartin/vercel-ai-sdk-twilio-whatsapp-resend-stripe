import { asUserId } from "@/modules/kernel/domain";
import { asEventExternalRef, asEventExternalSource } from "../../domain";

interface EventRecordRow {
	id: string;
	userId: string;
	userName: string;
	eventExternalSource: string;
	eventExternalRef: string;
}

export function mapEventRecordBase(row: EventRecordRow) {
	return {
		id: row.id,
		userId: asUserId(row.userId),
		userName: row.userName,
		eventExternalSource: asEventExternalSource(row.eventExternalSource),
		eventExternalRef: asEventExternalRef(row.eventExternalRef),
	};
}
