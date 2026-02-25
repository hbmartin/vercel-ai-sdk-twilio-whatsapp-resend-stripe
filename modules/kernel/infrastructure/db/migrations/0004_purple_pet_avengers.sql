CREATE TABLE "MembershipInvite" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tokenHash" varchar(64) NOT NULL,
	"email" varchar(64) NOT NULL,
	"name" varchar(128),
	"phone" varchar(32),
	"status" varchar(32) DEFAULT 'pending' NOT NULL,
	"stripeCustomerId" varchar(64),
	"stripeCheckoutSessionId" varchar(128),
	"expiresAt" timestamp,
	"completedAt" timestamp,
	"revokedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"createdBy" uuid
);
--> statement-breakpoint
CREATE TABLE "MembershipSubscription" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"userId" uuid NOT NULL,
	"inviteId" uuid,
	"stripeSubscriptionId" varchar(64) NOT NULL,
	"stripeCustomerId" varchar(64) NOT NULL,
	"stripeInvoiceId" varchar(64),
	"stripeInvoiceUrl" text,
	"status" varchar(32) NOT NULL,
	"tierId" varchar(32) NOT NULL,
	"currentPeriodStart" timestamp,
	"currentPeriodEnd" timestamp,
	"trialEnd" timestamp,
	"canceledAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "StripeWebhookEvent" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stripeEventId" varchar(64) NOT NULL,
	"eventType" varchar(64) NOT NULL,
	"status" varchar(32) DEFAULT 'pending' NOT NULL,
	"payload" jsonb,
	"error" text,
	"processedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "MembershipInvite" ADD CONSTRAINT "MembershipInvite_createdBy_User_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."User"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MembershipSubscription" ADD CONSTRAINT "MembershipSubscription_userId_User_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "MembershipSubscription" ADD CONSTRAINT "MembershipSubscription_inviteId_MembershipInvite_id_fk" FOREIGN KEY ("inviteId") REFERENCES "public"."MembershipInvite"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "MembershipInvite_token_hash_unique" ON "MembershipInvite" USING btree ("tokenHash");--> statement-breakpoint
CREATE INDEX "MembershipInvite_email_idx" ON "MembershipInvite" USING btree ("email");--> statement-breakpoint
CREATE INDEX "MembershipInvite_status_idx" ON "MembershipInvite" USING btree ("status");--> statement-breakpoint
CREATE INDEX "MembershipSubscription_userId_idx" ON "MembershipSubscription" USING btree ("userId");--> statement-breakpoint
CREATE UNIQUE INDEX "MembershipSubscription_stripeSub_unique" ON "MembershipSubscription" USING btree ("stripeSubscriptionId");--> statement-breakpoint
CREATE INDEX "MembershipSubscription_status_idx" ON "MembershipSubscription" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "StripeWebhookEvent_eventId_unique" ON "StripeWebhookEvent" USING btree ("stripeEventId");--> statement-breakpoint
CREATE INDEX "StripeWebhookEvent_status_idx" ON "StripeWebhookEvent" USING btree ("status");