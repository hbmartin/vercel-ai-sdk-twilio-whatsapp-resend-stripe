CREATE TABLE "IntroductionConsentAttempt" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workflowId" uuid NOT NULL,
	"candidateUserId" uuid NOT NULL,
	"position" integer NOT NULL,
	"status" varchar(64) DEFAULT 'queued' NOT NULL,
	"aiIntro" text,
	"editedIntro" text,
	"requestedAt" timestamp,
	"fallbackRequestedAt" timestamp,
	"respondedAt" timestamp,
	"timedOutAt" timestamp,
	"expiresAt" timestamp,
	"sourceChannel" varchar(32),
	"responseChannel" varchar(32),
	"responseText" text,
	"declineReason" varchar(32),
	"followUpAttemptCount" integer DEFAULT 0 NOT NULL,
	"nextFollowUpAt" timestamp,
	"attemptVersion" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "IntroductionConsentWorkflow" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"introductionRequestId" uuid NOT NULL,
	"status" varchar(64) DEFAULT 'queue_pending' NOT NULL,
	"activeAttemptId" uuid,
	"introductionId" uuid,
	"requesterConnectionConfirmed" boolean,
	"targetConnectionConfirmed" boolean,
	"requesterFeedbackStatus" varchar(32) DEFAULT 'pending' NOT NULL,
	"requesterFeedbackRating" integer,
	"requesterFeedbackText" text,
	"targetFeedbackStatus" varchar(32) DEFAULT 'pending' NOT NULL,
	"targetFeedbackRating" integer,
	"targetFeedbackText" text,
	"followUpAttemptCount" integer DEFAULT 0 NOT NULL,
	"nextFollowUpAt" timestamp,
	"exhaustedAt" timestamp,
	"createdByAdminId" uuid,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "IntroductionFollowUpTask" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"introductionId" uuid,
	"workflowId" uuid,
	"participantUserId" uuid NOT NULL,
	"participantRole" varchar(32) NOT NULL,
	"taskType" varchar(64) NOT NULL,
	"dueAt" timestamp NOT NULL,
	"status" varchar(32) DEFAULT 'pending' NOT NULL,
	"completedAt" timestamp,
	"assignedAdminId" uuid,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "TemplateConfiguration" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actionKey" varchar(128) NOT NULL,
	"contentSid" varchar(64) NOT NULL,
	"description" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "IntroductionConsentAttempt" ADD CONSTRAINT "IntroductionConsentAttempt_workflowId_IntroductionConsentWorkflow_id_fk" FOREIGN KEY ("workflowId") REFERENCES "public"."IntroductionConsentWorkflow"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "IntroductionConsentAttempt" ADD CONSTRAINT "IntroductionConsentAttempt_candidateUserId_User_id_fk" FOREIGN KEY ("candidateUserId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "IntroductionConsentWorkflow" ADD CONSTRAINT "IntroductionConsentWorkflow_introductionRequestId_IntroductionRequest_id_fk" FOREIGN KEY ("introductionRequestId") REFERENCES "public"."IntroductionRequest"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "IntroductionConsentWorkflow" ADD CONSTRAINT "IntroductionConsentWorkflow_introductionId_Introduction_id_fk" FOREIGN KEY ("introductionId") REFERENCES "public"."Introduction"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "IntroductionConsentWorkflow" ADD CONSTRAINT "IntroductionConsentWorkflow_createdByAdminId_User_id_fk" FOREIGN KEY ("createdByAdminId") REFERENCES "public"."User"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "IntroductionFollowUpTask" ADD CONSTRAINT "IntroductionFollowUpTask_introductionId_Introduction_id_fk" FOREIGN KEY ("introductionId") REFERENCES "public"."Introduction"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "IntroductionFollowUpTask" ADD CONSTRAINT "IntroductionFollowUpTask_workflowId_IntroductionConsentWorkflow_id_fk" FOREIGN KEY ("workflowId") REFERENCES "public"."IntroductionConsentWorkflow"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "IntroductionFollowUpTask" ADD CONSTRAINT "IntroductionFollowUpTask_participantUserId_User_id_fk" FOREIGN KEY ("participantUserId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "IntroductionFollowUpTask" ADD CONSTRAINT "IntroductionFollowUpTask_assignedAdminId_User_id_fk" FOREIGN KEY ("assignedAdminId") REFERENCES "public"."User"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "IntroductionConsentAttempt_workflow_position_unique" ON "IntroductionConsentAttempt" USING btree ("workflowId","position");--> statement-breakpoint
CREATE INDEX "IntroductionConsentAttempt_candidate_status_idx" ON "IntroductionConsentAttempt" USING btree ("candidateUserId","status");--> statement-breakpoint
CREATE INDEX "IntroductionConsentAttempt_status_expiresAt_idx" ON "IntroductionConsentAttempt" USING btree ("status","expiresAt");--> statement-breakpoint
CREATE INDEX "IntroductionConsentAttempt_workflowId_idx" ON "IntroductionConsentAttempt" USING btree ("workflowId");--> statement-breakpoint
CREATE INDEX "IntroductionConsentWorkflow_requestId_idx" ON "IntroductionConsentWorkflow" USING btree ("introductionRequestId");--> statement-breakpoint
CREATE INDEX "IntroductionConsentWorkflow_status_followUp_idx" ON "IntroductionConsentWorkflow" USING btree ("status","nextFollowUpAt");--> statement-breakpoint
CREATE INDEX "IntroductionConsentWorkflow_activeAttemptId_idx" ON "IntroductionConsentWorkflow" USING btree ("activeAttemptId");--> statement-breakpoint
CREATE UNIQUE INDEX "IntroductionConsentWorkflow_nonTerminal_request_unique" ON "IntroductionConsentWorkflow" USING btree ("introductionRequestId") WHERE "IntroductionConsentWorkflow"."status" NOT IN ('feedback_received', 'closed_feedback_incomplete', 'queue_exhausted_admin_review', 'closed_no_response');--> statement-breakpoint
CREATE INDEX "IntroductionFollowUpTask_status_dueAt_idx" ON "IntroductionFollowUpTask" USING btree ("status","dueAt");--> statement-breakpoint
CREATE INDEX "IntroductionFollowUpTask_workflowId_idx" ON "IntroductionFollowUpTask" USING btree ("workflowId");--> statement-breakpoint
CREATE INDEX "IntroductionFollowUpTask_introductionId_idx" ON "IntroductionFollowUpTask" USING btree ("introductionId");--> statement-breakpoint
CREATE INDEX "IntroductionFollowUpTask_participantUserId_idx" ON "IntroductionFollowUpTask" USING btree ("participantUserId");--> statement-breakpoint
CREATE UNIQUE INDEX "TemplateConfiguration_actionKey_unique" ON "TemplateConfiguration" USING btree ("actionKey");