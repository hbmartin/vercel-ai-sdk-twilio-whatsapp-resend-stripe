import type { TwilioDebuggerEvent, TwilioDebuggerLevel } from "../../domain";

export interface DebuggerEventRepository {
	save: (event: TwilioDebuggerEvent) => Promise<void>;
	listRecent: (params: { limit: number }) => Promise<TwilioDebuggerEvent[]>;
	countByLevel: (params: {
		since: Date;
	}) => Promise<Record<TwilioDebuggerLevel, number>>;
}
