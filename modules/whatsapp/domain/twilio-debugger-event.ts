import type {
	ResourceSid,
	TwilioDebuggerEventId,
	TwilioSid,
	UrlString,
} from "./ids";

export const TWILIO_DEBUGGER_LEVELS = ["ERROR", "WARNING"] as const;

export type TwilioDebuggerLevel = (typeof TWILIO_DEBUGGER_LEVELS)[number];

export interface TwilioDebuggerEvent {
	id: TwilioDebuggerEventId;
	twilioSid: TwilioSid;
	level: TwilioDebuggerLevel;
	errorCode?: string | undefined;
	resourceSid?: ResourceSid | undefined;
	moreInfoUrl?: UrlString | undefined;
	webhookDetails?: Record<string, unknown> | undefined;
	receivedAt: Date;
}
