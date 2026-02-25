ALTER TABLE "User" ADD COLUMN "totp_secret_encrypted" text;--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "is_totp_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "last_totp_used_at" timestamp;