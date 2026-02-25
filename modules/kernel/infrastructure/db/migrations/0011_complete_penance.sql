DROP INDEX "MembershipInvite_email_idx";--> statement-breakpoint
DROP INDEX "MembershipInvite_status_idx";--> statement-breakpoint
ALTER TABLE "MembershipInvite" ADD COLUMN "token" varchar(64) NOT NULL;--> statement-breakpoint
ALTER TABLE "MembershipInvite" ADD COLUMN "userId" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "status" varchar(32) DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "MembershipInvite" ADD CONSTRAINT "MembershipInvite_userId_User_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "MembershipInvite_token_unique" ON "MembershipInvite" USING btree ("token");--> statement-breakpoint
CREATE INDEX "MembershipInvite_userId_idx" ON "MembershipInvite" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "User_status_idx" ON "User" USING btree ("status");--> statement-breakpoint
ALTER TABLE "MembershipInvite" DROP COLUMN "email";--> statement-breakpoint
ALTER TABLE "MembershipInvite" DROP COLUMN "name";--> statement-breakpoint
ALTER TABLE "MembershipInvite" DROP COLUMN "phone";--> statement-breakpoint
ALTER TABLE "MembershipInvite" DROP COLUMN "status";