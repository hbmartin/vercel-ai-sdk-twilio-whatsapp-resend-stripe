DROP INDEX "Message_chatId_idx";--> statement-breakpoint
CREATE INDEX "MembershipSubscription_tierId_idx" ON "MembershipSubscription" USING btree ("tierId");--> statement-breakpoint
CREATE INDEX "Message_chatId_createdAt_idx" ON "Message" USING btree ("chatId","createdAt");--> statement-breakpoint
CREATE INDEX "ScheduledMessage_status_scheduledAt_idx" ON "ScheduledMessage" USING btree ("status","scheduledAt") WHERE "ScheduledMessage"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "WebhookLog_source_createdAt_idx" ON "WebhookLog" USING btree ("source","createdAt");