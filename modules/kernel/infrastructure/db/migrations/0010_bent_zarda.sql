CREATE TABLE "EmailStatusLog" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"externalId" varchar(255),
	"status" varchar(64) NOT NULL,
	"metadata" jsonb,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"lastUpdatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "EmailStatusLog_externalId_unique" ON "EmailStatusLog" USING btree ("externalId") WHERE "EmailStatusLog"."externalId" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "EmailStatusLog_lastUpdatedAt_idx" ON "EmailStatusLog" USING btree ("lastUpdatedAt");