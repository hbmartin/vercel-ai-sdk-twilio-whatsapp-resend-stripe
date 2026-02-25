import { z } from "zod";
import type { UserId } from "@/modules/kernel/domain";

export const eventExternalSourceSchema = z
	.string()
	.min(1)
	.brand<"EventExternalSource">();

export type EventExternalSource = z.infer<typeof eventExternalSourceSchema>;

export const eventExternalRefSchema = z
	.string()
	.min(1)
	.brand<"EventExternalRef">();

export type EventExternalRef = z.infer<typeof eventExternalRefSchema>;

export function asEventExternalSource(value: string): EventExternalSource {
	return eventExternalSourceSchema.parse(value);
}

export function asEventExternalRef(value: string): EventExternalRef {
	return eventExternalRefSchema.parse(value);
}

export const eventStatusSchema = z.enum([
	"rsvp_available",
	"already_rsvped",
	"sold_out",
	"waitlist",
	"closed",
]);

export type EventStatus = z.infer<typeof eventStatusSchema>;

export const eventVenueSchema = z.object({
	name: z.string(),
	city: z.string(),
	state: z.string(),
});

export type EventVenue = z.infer<typeof eventVenueSchema>;

const eventBaseSchema = z.object({
	id: z.number().int().positive(),
	externalSource: eventExternalSourceSchema,
	externalRef: eventExternalRefSchema,
	title: z.string(),
	time: z.string(),
	venue: eventVenueSchema,
	guests: z.number().int().nonnegative().optional(),
	status: eventStatusSchema,
	stage: z.string().optional(),
	eventType: z.string().optional(),
});

const scheduledEventSchema = eventBaseSchema.merge(
	z.object({
		schedule: z.literal("scheduled"),
		date: z.string(),
		datetime: z.iso.datetime({ local: true, offset: true }),
	}),
);

const unscheduledEventSchema = eventBaseSchema.merge(
	z.object({
		schedule: z.literal("unscheduled"),
		date: z.undefined().optional(),
		datetime: z.undefined().optional(),
	}),
);

export const eventSchema = z.discriminatedUnion("schedule", [
	scheduledEventSchema,
	unscheduledEventSchema,
]);

export type Event = z.infer<typeof eventSchema>;

export const upcomingEventsFeedSchema = z.object({
	platform: z.string(),
	section: z.string(),
	description: z.string(),
	events: z.array(eventSchema),
});

export type UpcomingEventsFeed = z.infer<typeof upcomingEventsFeedSchema>;

export const rsvpToEventResultSchema = z.discriminatedUnion("outcome", [
	z.object({
		outcome: z.literal("success"),
		event: eventSchema,
	}),
	z.object({
		outcome: z.literal("already_rsvped"),
		event: eventSchema,
	}),
	z.object({
		outcome: z.literal("not_found"),
		eventId: z.number().int().positive(),
	}),
	z.object({
		outcome: z.literal("not_open"),
		event: eventSchema,
	}),
]);

export type RsvpToEventResult = z.infer<typeof rsvpToEventResultSchema>;

export interface AdminEventSummary {
	event: Event;
	rsvpCount: number;
}

export interface EventRsvpRecord {
	id: string;
	userId: UserId;
	userName: string;
	eventExternalSource: EventExternalSource;
	eventExternalRef: EventExternalRef;
	rsvpedAt: Date;
}

export interface EventViewRecord {
	id: string;
	userId: UserId;
	userName: string;
	eventExternalSource: EventExternalSource;
	eventExternalRef: EventExternalRef;
	viewedAt: Date;
}

export interface AdminEventDetail {
	rsvps: EventRsvpRecord[];
	views: EventViewRecord[];
}
