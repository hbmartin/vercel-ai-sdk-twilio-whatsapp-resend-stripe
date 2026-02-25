CREATE TABLE "Introduction" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requestId" uuid NOT NULL,
	"createdByAdminId" uuid NOT NULL,
	"user1Id" uuid NOT NULL,
	"user2Id" uuid NOT NULL,
	"aiIntro" text NOT NULL,
	"editedIntro" text NOT NULL,
	"user1EmailId" text,
	"user2EmailId" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"promptVersion" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "Introduction_pair_order_check" CHECK ("Introduction"."user1Id" < "Introduction"."user2Id")
);
--> statement-breakpoint
CREATE TABLE "IntroductionRequest" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requesterUserId" uuid NOT NULL,
	"originalMessages" jsonb NOT NULL,
	"structuredCriteria" jsonb NOT NULL,
	"notes" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "Introduction" ADD CONSTRAINT "Introduction_requestId_IntroductionRequest_id_fk" FOREIGN KEY ("requestId") REFERENCES "public"."IntroductionRequest"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Introduction" ADD CONSTRAINT "Introduction_createdByAdminId_User_id_fk" FOREIGN KEY ("createdByAdminId") REFERENCES "public"."User"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Introduction" ADD CONSTRAINT "Introduction_user1Id_User_id_fk" FOREIGN KEY ("user1Id") REFERENCES "public"."User"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Introduction" ADD CONSTRAINT "Introduction_user2Id_User_id_fk" FOREIGN KEY ("user2Id") REFERENCES "public"."User"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "IntroductionRequest" ADD CONSTRAINT "IntroductionRequest_requesterUserId_User_id_fk" FOREIGN KEY ("requesterUserId") REFERENCES "public"."User"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "Introduction_pair_unique" ON "Introduction" USING btree ("user1Id","user2Id");--> statement-breakpoint
CREATE INDEX "Introduction_requestId_idx" ON "Introduction" USING btree ("requestId");--> statement-breakpoint
CREATE INDEX "Introduction_user1_idx" ON "Introduction" USING btree ("user1Id");--> statement-breakpoint
CREATE INDEX "Introduction_user2_idx" ON "Introduction" USING btree ("user2Id");--> statement-breakpoint
CREATE INDEX "IntroductionRequest_requester_createdAt_idx" ON "IntroductionRequest" USING btree ("requesterUserId","createdAt");--> statement-breakpoint
CREATE INDEX "IntroductionRequest_createdAt_idx" ON "IntroductionRequest" USING btree ("createdAt");