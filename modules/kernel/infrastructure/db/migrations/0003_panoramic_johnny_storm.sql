DROP INDEX "Chat_userId_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "Chat_userId_unique" ON "Chat" USING btree ("userId");