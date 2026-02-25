CREATE TABLE "AdminActionPermission" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userId" uuid NOT NULL,
	"permissionKey" varchar(128) NOT NULL,
	"scopeType" varchar(32) DEFAULT 'global' NOT NULL,
	"scopeId" varchar(128),
	"grantedAt" timestamp DEFAULT now() NOT NULL,
	"grantedBy" uuid,
	"revokedAt" timestamp,
	"revokedBy" uuid
);
--> statement-breakpoint
ALTER TABLE "AdminActionPermission" ADD CONSTRAINT "AdminActionPermission_userId_User_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "AdminActionPermission" ADD CONSTRAINT "AdminActionPermission_grantedBy_User_id_fk" FOREIGN KEY ("grantedBy") REFERENCES "public"."User"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "AdminActionPermission" ADD CONSTRAINT "AdminActionPermission_revokedBy_User_id_fk" FOREIGN KEY ("revokedBy") REFERENCES "public"."User"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "AdminActionPermission_active_global_unique" ON "AdminActionPermission" USING btree ("userId","permissionKey","scopeType") WHERE "AdminActionPermission"."revokedAt" IS NULL AND "AdminActionPermission"."scopeType" = 'global';--> statement-breakpoint
CREATE UNIQUE INDEX "AdminActionPermission_active_scoped_unique" ON "AdminActionPermission" USING btree ("userId","permissionKey","scopeType","scopeId") WHERE "AdminActionPermission"."revokedAt" IS NULL AND "AdminActionPermission"."scopeType" <> 'global' AND "AdminActionPermission"."scopeId" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "AdminActionPermission_user_active_idx" ON "AdminActionPermission" USING btree ("userId","permissionKey") WHERE "AdminActionPermission"."revokedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "AdminActionPermission_permission_active_idx" ON "AdminActionPermission" USING btree ("permissionKey") WHERE "AdminActionPermission"."revokedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "AdminActionPermission_scope_active_idx" ON "AdminActionPermission" USING btree ("scopeType","scopeId") WHERE "AdminActionPermission"."revokedAt" IS NULL;