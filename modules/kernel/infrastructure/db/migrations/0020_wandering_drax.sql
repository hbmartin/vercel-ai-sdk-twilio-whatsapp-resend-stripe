ALTER TABLE "Introduction" DROP CONSTRAINT "Introduction_createdByAdminId_User_id_fk";
--> statement-breakpoint
ALTER TABLE "Introduction" ALTER COLUMN "createdByAdminId" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "Introduction" ADD CONSTRAINT "Introduction_createdByAdminId_User_id_fk" FOREIGN KEY ("createdByAdminId") REFERENCES "public"."User"("id") ON DELETE set null ON UPDATE no action;