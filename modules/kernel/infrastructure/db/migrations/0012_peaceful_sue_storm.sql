CREATE TABLE "EventRsvp" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userId" uuid NOT NULL,
	"eventExternalSource" varchar(64) NOT NULL,
	"eventExternalRef" varchar(128) NOT NULL,
	"rsvpedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "EventViewLog" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userId" uuid NOT NULL,
	"eventExternalSource" varchar(64) NOT NULL,
	"eventExternalRef" varchar(128) NOT NULL,
	"viewedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "EventRsvp" ADD CONSTRAINT "EventRsvp_userId_User_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "EventViewLog" ADD CONSTRAINT "EventViewLog_userId_User_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "EventRsvp_user_event_unique" ON "EventRsvp" USING btree ("userId","eventExternalSource","eventExternalRef");--> statement-breakpoint
CREATE INDEX "EventRsvp_event_idx" ON "EventRsvp" USING btree ("eventExternalSource","eventExternalRef");--> statement-breakpoint
CREATE INDEX "EventViewLog_event_idx" ON "EventViewLog" USING btree ("eventExternalSource","eventExternalRef");--> statement-breakpoint
CREATE INDEX "EventViewLog_user_viewedAt_idx" ON "EventViewLog" USING btree ("userId","viewedAt");