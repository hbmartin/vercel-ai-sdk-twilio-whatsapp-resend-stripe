ALTER TABLE "User" ADD COLUMN "name" varchar(128);--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "kind" varchar(32) DEFAULT 'internal' NOT NULL;--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "external_source" varchar(64);--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "external_ref" varchar(128);--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "last_external_verification_at" timestamp;--> statement-breakpoint
CREATE UNIQUE INDEX "User_external_identity_unique" ON "User" USING btree ("external_source","external_ref");--> statement-breakpoint
ALTER TABLE "User" ADD CONSTRAINT "User_external_consistency" CHECK (
			("User"."kind" = 'external' AND "User"."external_source" IS NOT NULL AND "User"."external_ref" IS NOT NULL AND "User"."password" IS NULL)
			OR
			("User"."kind" = 'internal' AND "User"."password" IS NOT NULL)
		);