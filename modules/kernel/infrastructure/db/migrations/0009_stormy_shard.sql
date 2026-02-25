ALTER TABLE "MembershipInvite" ALTER COLUMN "name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "MembershipInvite" ALTER COLUMN "phone" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "User" ALTER COLUMN "name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "User" ALTER COLUMN "kind" DROP DEFAULT;