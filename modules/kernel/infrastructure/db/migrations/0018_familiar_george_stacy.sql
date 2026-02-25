ALTER TABLE "IntroductionRequest" DROP CONSTRAINT "IntroductionRequest_requesterUserId_User_id_fk";
--> statement-breakpoint
ALTER TABLE "IntroductionRequest" ADD CONSTRAINT "IntroductionRequest_requesterUserId_User_id_fk" FOREIGN KEY ("requesterUserId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;