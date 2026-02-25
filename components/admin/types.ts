export type AvailableSectionKeys =
	| "managers"
	| "access"
	| "audit"
	| "introductions"
	| "invites"
	| "subscriptions"
	| "funnel"
	| "messages"
	| "events"
	| "templates"
	| "twilio-alerts"
	| "email-status";

export type AvailableSections = Record<AvailableSectionKeys, boolean>;
