ALTER TABLE "Introduction" DROP CONSTRAINT "Introduction_requestId_IntroductionRequest_id_fk";
--> statement-breakpoint
ALTER TABLE "Introduction" DROP CONSTRAINT "Introduction_createdByAdminId_User_id_fk";
--> statement-breakpoint
ALTER TABLE "Introduction" DROP CONSTRAINT "Introduction_user1Id_User_id_fk";
--> statement-breakpoint
ALTER TABLE "Introduction" DROP CONSTRAINT "Introduction_user2Id_User_id_fk";
--> statement-breakpoint
ALTER TABLE "Introduction" ADD CONSTRAINT "Introduction_requestId_IntroductionRequest_id_fk" FOREIGN KEY ("requestId") REFERENCES "public"."IntroductionRequest"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Introduction" ADD CONSTRAINT "Introduction_createdByAdminId_User_id_fk" FOREIGN KEY ("createdByAdminId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Introduction" ADD CONSTRAINT "Introduction_user1Id_User_id_fk" FOREIGN KEY ("user1Id") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Introduction" ADD CONSTRAINT "Introduction_user2Id_User_id_fk" FOREIGN KEY ("user2Id") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;