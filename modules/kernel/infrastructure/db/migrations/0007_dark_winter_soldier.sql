CREATE TABLE "TwilioDebuggerEvent" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"twilioSid" varchar(64) NOT NULL,
	"level" varchar(16) NOT NULL,
	"errorCode" varchar(32),
	"resourceSid" varchar(64),
	"moreInfoUrl" text,
	"webhookDetails" jsonb,
	"receivedAt" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "Message" ALTER COLUMN "source" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "WebhookLog" ADD COLUMN "deliveryStatus" varchar(32);--> statement-breakpoint
ALTER TABLE "WebhookLog" ADD COLUMN "deliveryStatusUpdatedAt" timestamp;--> statement-breakpoint
CREATE UNIQUE INDEX "TwilioDebuggerEvent_twilioSid_unique" ON "TwilioDebuggerEvent" USING btree ("twilioSid");