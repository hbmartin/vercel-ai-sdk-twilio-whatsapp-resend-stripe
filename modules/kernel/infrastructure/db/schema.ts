import { type InferSelectModel, sql } from "drizzle-orm";
import {
	boolean,
	check,
	index,
	integer,
	jsonb,
	pgTable,
	// biome-ignore lint/suspicious/noDeprecatedImports: drizzle-orm primaryKey function is still the standard API
	primaryKey,
	text,
	timestamp,
	uniqueIndex,
	uuid,
	varchar,
} from "drizzle-orm/pg-core";
import { z } from "zod";

import {
	asMessageSid,
	type E164PhoneNumber,
	e164PhoneNumberSchema,
	type MessageSid,
} from "@/modules/kernel/domain";

/**
 * Content variables for scheduled message templates.
 * Maps placeholder keys to their substitution values.
 */
export interface ScheduledMessageContentVariables {
	[key: string]: string;
}

/**
 * Individual result item for a successful message send.
 */
export interface ScheduledMessageSentItem {
	phone: E164PhoneNumber;
	messageSid: MessageSid;
}

/**
 * Individual result item for a failed message send.
 */
export interface ScheduledMessageFailedItem {
	phone: E164PhoneNumber;
	error: string;
}

/**
 * Results from processing a scheduled message.
 * Contains arrays of successful and failed sends.
 */
export interface ScheduledMessageResults {
	sent: ScheduledMessageSentItem[];
	failed: ScheduledMessageFailedItem[];
}

const scheduledMessageMessageSidSchema = z.string().transform(asMessageSid);

export const scheduledMessageContentVariablesSchema: z.ZodType<ScheduledMessageContentVariables> =
	z.record(z.string(), z.string());

export const scheduledMessageRecipientsSchema = z.array(e164PhoneNumberSchema);

const scheduledMessageSentItemSchema: z.ZodType<ScheduledMessageSentItem> =
	z.object({
		phone: e164PhoneNumberSchema,
		messageSid: scheduledMessageMessageSidSchema,
	});

const scheduledMessageFailedItemSchema: z.ZodType<ScheduledMessageFailedItem> =
	z.object({
		phone: e164PhoneNumberSchema,
		error: z.string(),
	});

export const scheduledMessageResultsSchema: z.ZodType<ScheduledMessageResults> =
	z.object({
		sent: z.array(scheduledMessageSentItemSchema),
		failed: z.array(scheduledMessageFailedItemSchema),
	});

export const user = pgTable(
	"User",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		name: varchar("name", { length: 128 }).notNull(),
		kind: varchar("kind", { length: 32 }).notNull(),
		status: varchar("status", { length: 32 }).notNull().default("active"),
		email: varchar("email", { length: 64 }).notNull().unique(),
		phone: varchar("phone", { length: 32 }).notNull().unique(),
		password: varchar("password", { length: 64 }),
		totpSecretEncrypted: text("totp_secret_encrypted"),
		isTotpEnabled: boolean("is_totp_enabled").notNull().default(false),
		lastTotpUsedAt: timestamp("last_totp_used_at"),
		externalSource: varchar("external_source", { length: 64 }),
		externalRef: varchar("external_ref", { length: 128 }),
		lastExternalVerificationAt: timestamp("last_external_verification_at"),
		onboardingProfile: jsonb("onboarding_profile").$type<Record<
			string,
			unknown
		> | null>(),
		onboardingSummary: text("onboarding_summary"),
	},
	(table) => ({
		statusIdx: index("User_status_idx").on(table.status),
		externalIdentityUnique: uniqueIndex("User_external_identity_unique").on(
			table.externalSource,
			table.externalRef,
		),
		externalConsistency: check(
			"User_external_consistency",
			sql`
			(${table.kind} = 'external' AND ${table.externalSource} IS NOT NULL AND ${table.externalRef} IS NOT NULL AND ${table.password} IS NULL)
			OR
			(${table.kind} = 'internal' AND ${table.password} IS NOT NULL)
		`,
		),
	}),
);

export type User = InferSelectModel<typeof user>;

export const adminActionPermission = pgTable(
	"AdminActionPermission",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		userId: uuid("userId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		permissionKey: varchar("permissionKey", { length: 128 }).notNull(),
		scopeType: varchar("scopeType", { length: 32 }).notNull().default("global"),
		scopeId: varchar("scopeId", { length: 128 }),
		grantedAt: timestamp("grantedAt").notNull().defaultNow(),
		grantedBy: uuid("grantedBy").references(() => user.id, {
			onDelete: "set null",
		}),
		revokedAt: timestamp("revokedAt"),
		revokedBy: uuid("revokedBy").references(() => user.id, {
			onDelete: "set null",
		}),
	},
	(table) => ({
		activeGlobalUnique: uniqueIndex(
			"AdminActionPermission_active_global_unique",
		)
			.on(table.userId, table.permissionKey, table.scopeType)
			.where(sql`${table.revokedAt} IS NULL AND ${table.scopeType} = 'global'`),
		activeScopedUnique: uniqueIndex(
			"AdminActionPermission_active_scoped_unique",
		)
			.on(table.userId, table.permissionKey, table.scopeType, table.scopeId)
			.where(
				sql`${table.revokedAt} IS NULL AND ${table.scopeType} <> 'global' AND ${table.scopeId} IS NOT NULL`,
			),
		activeByUserIdx: index("AdminActionPermission_user_active_idx")
			.on(table.userId, table.permissionKey)
			.where(sql`${table.revokedAt} IS NULL`),
		activeByPermissionIdx: index("AdminActionPermission_permission_active_idx")
			.on(table.permissionKey)
			.where(sql`${table.revokedAt} IS NULL`),
		activeByScopeIdx: index("AdminActionPermission_scope_active_idx")
			.on(table.scopeType, table.scopeId)
			.where(sql`${table.revokedAt} IS NULL`),
	}),
);

export type AdminActionPermission = InferSelectModel<
	typeof adminActionPermission
>;

export const chat = pgTable(
	"Chat",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		createdAt: timestamp("createdAt").notNull(),
		title: text("title").notNull(),
		userId: uuid("userId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		messageSid: varchar("messageSid", { length: 64 }),
		lastContext: jsonb("lastContext").$type<Record<string, unknown> | null>(),
	},
	(table) => ({
		userIdUnique: uniqueIndex("Chat_userId_unique").on(table.userId),
	}),
);

export type Chat = InferSelectModel<typeof chat>;

export const message = pgTable(
	"Message",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		chatId: uuid("chatId")
			.notNull()
			.references(() => chat.id, { onDelete: "cascade" }),
		role: varchar("role", { length: 64 }).notNull(),
		parts: jsonb("parts").$type<unknown[]>().notNull(),
		attachments: jsonb("attachments").notNull(),
		metadata: jsonb("metadata").$type<Record<string, unknown> | null>(),
		createdAt: timestamp("createdAt").notNull(),
		source: integer("source").notNull(),
	},
	(table) => ({
		chatIdCreatedAtIdx: index("Message_chatId_createdAt_idx").on(
			table.chatId,
			table.createdAt,
		),
	}),
);

export type DBMessage = InferSelectModel<typeof message>;

export const vote = pgTable(
	"Vote",
	{
		chatId: uuid("chatId")
			.notNull()
			.references(() => chat.id, { onDelete: "cascade" }),
		messageId: uuid("messageId")
			.notNull()
			.references(() => message.id, { onDelete: "cascade" }),
		isUpvoted: boolean("isUpvoted").notNull(),
	},
	(table) => ({
		pk: primaryKey({ columns: [table.chatId, table.messageId] }),
		messageIdIdx: index("Vote_messageId_idx").on(table.messageId),
	}),
);

export type Vote = InferSelectModel<typeof vote>;

export const document = pgTable(
	"Document",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		createdAt: timestamp("createdAt").notNull(),
		title: text("title").notNull(),
		content: text("content"),
		kind: varchar("text", { enum: ["text", "sheet"] })
			.notNull()
			.default("text"),
		userId: uuid("userId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
	},
	(table) => ({
		userIdIdx: index("Document_userId_idx").on(table.userId),
	}),
);

export type Document = InferSelectModel<typeof document>;

export const suggestion = pgTable(
	"Suggestion",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		documentId: uuid("documentId")
			.notNull()
			.references(() => document.id, { onDelete: "cascade" }),
		originalText: text("originalText").notNull(),
		suggestedText: text("suggestedText").notNull(),
		description: text("description"),
		isResolved: boolean("isResolved").notNull().default(false),
		userId: uuid("userId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		createdAt: timestamp("createdAt").notNull(),
	},
	(table) => ({
		documentIdIdx: index("Suggestion_documentId_idx").on(table.documentId),
	}),
);

export type Suggestion = InferSelectModel<typeof suggestion>;

export const stream = pgTable(
	"Stream",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		chatId: uuid("chatId")
			.notNull()
			.references(() => chat.id, { onDelete: "cascade" }),
		createdAt: timestamp("createdAt").notNull(),
	},
	(table) => ({
		chatIdIdx: index("Stream_chatId_idx").on(table.chatId),
	}),
);

export type Stream = InferSelectModel<typeof stream>;

export const webhookLog = pgTable(
	"WebhookLog",
	{
		id: uuid("id").notNull().defaultRandom().primaryKey(),
		source: varchar("source", { length: 64 }).notNull(),
		direction: varchar("direction", { length: 16 }),
		status: varchar("status", { length: 64 }),
		deliveryStatus: varchar("deliveryStatus", { length: 32 }),
		deliveryStatusUpdatedAt: timestamp("deliveryStatusUpdatedAt"),
		requestUrl: text("requestUrl"),
		messageSid: varchar("messageSid", { length: 64 }),
		fromNumber: varchar("fromNumber", { length: 64 }),
		toNumber: varchar("toNumber", { length: 64 }),
		payload: jsonb("payload"),
		error: text("error"),
		createdAt: timestamp("createdAt").notNull().defaultNow(),
	},
	(table) => ({
		messageSidUnique: uniqueIndex("WebhookLog_messageSid_unique").on(
			table.messageSid,
		),
		sourceCreatedAtIdx: index("WebhookLog_source_createdAt_idx").on(
			table.source,
			table.createdAt,
		),
	}),
);

export type WebhookLog = InferSelectModel<typeof webhookLog>;

export const twilioDebuggerEvent = pgTable(
	"TwilioDebuggerEvent",
	{
		id: uuid("id").notNull().defaultRandom().primaryKey(),
		twilioSid: varchar("twilioSid", { length: 64 }).notNull(),
		level: varchar("level", { length: 16 }).notNull(),
		errorCode: varchar("errorCode", { length: 32 }),
		resourceSid: varchar("resourceSid", { length: 64 }),
		moreInfoUrl: text("moreInfoUrl"),
		webhookDetails: jsonb("webhookDetails").$type<Record<
			string,
			unknown
		> | null>(),
		receivedAt: timestamp("receivedAt").notNull(),
	},
	(table) => ({
		twilioSidUnique: uniqueIndex("TwilioDebuggerEvent_twilioSid_unique").on(
			table.twilioSid,
		),
	}),
);

// WhatsApp Message Templates synced from Twilio Content API
export const messageTemplate = pgTable(
	"MessageTemplate",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		// Twilio Content SID (HXxxxxxxxx format)
		contentSid: varchar("contentSid", { length: 64 }).notNull(),
		// Human-readable name
		friendlyName: varchar("friendlyName", { length: 256 }).notNull(),
		// ISO 639-1 language code (e.g., "en")
		language: varchar("language", { length: 10 }).notNull(),
		// Template variables definition (e.g., {"1": "customer_name"})
		variables: jsonb("variables").$type<Record<string, string> | null>(),
		// Content types (twilio/text, twilio/quick-reply, etc.)
		types: jsonb("types").$type<Record<string, unknown>>().notNull(),
		// WhatsApp approval status
		whatsappApprovalStatus: varchar("whatsappApprovalStatus", {
			length: 32,
		}).default("unsubmitted"),
		// WhatsApp template name (required for approval)
		whatsappTemplateName: varchar("whatsappTemplateName", { length: 256 }),
		// WhatsApp category (UTILITY, MARKETING, AUTHENTICATION)
		whatsappCategory: varchar("whatsappCategory", { length: 32 }),
		// Rejection reason from WhatsApp (if rejected)
		rejectionReason: text("rejectionReason"),
		// Timestamps from Twilio
		twilioCreatedAt: timestamp("twilioCreatedAt"),
		twilioUpdatedAt: timestamp("twilioUpdatedAt"),
		// Local timestamps
		createdAt: timestamp("createdAt").notNull().defaultNow(),
		updatedAt: timestamp("updatedAt").notNull().defaultNow(),
		lastSyncedAt: timestamp("lastSyncedAt").notNull().defaultNow(),
		// Soft delete flag
		isDeleted: boolean("isDeleted").notNull().default(false),
	},
	(table) => ({
		contentSidUnique: uniqueIndex("MessageTemplate_contentSid_unique").on(
			table.contentSid,
		),
	}),
);

export type MessageTemplate = InferSelectModel<typeof messageTemplate>;

// Scheduled Messages - queue for future template sends
export const scheduledMessage = pgTable(
	"ScheduledMessage",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		// Reference to template (optional - can use contentSid directly)
		templateId: uuid("templateId").references(() => messageTemplate.id),
		// Direct content SID (for templates not in local DB)
		contentSid: varchar("contentSid", { length: 64 }),
		// Variable values for this send
		contentVariables: jsonb(
			"contentVariables",
		).$type<ScheduledMessageContentVariables | null>(),
		// Recipient phone numbers (E.164 format)
		recipients: jsonb("recipients").$type<E164PhoneNumber[]>().notNull(),
		// When to send
		scheduledAt: timestamp("scheduledAt").notNull(),
		// Execution status
		status: varchar("status", { length: 32 }).notNull().default("pending"),
		// Results after sending
		results: jsonb("results").$type<ScheduledMessageResults | null>(),
		// Error if failed
		error: text("error"),
		// Processing timestamps
		processedAt: timestamp("processedAt"),
		createdAt: timestamp("createdAt").notNull().defaultNow(),
		// Who scheduled this
		createdBy: varchar("createdBy", { length: 256 }),
	},
	(table) => ({
		pendingScheduledAtIdx: index("ScheduledMessage_status_scheduledAt_idx")
			.on(table.status, table.scheduledAt)
			.where(sql`${table.status} = 'pending'`),
	}),
);

export type ScheduledMessage = InferSelectModel<typeof scheduledMessage>;

// Membership Invites for Stripe-powered checkout flow
export const membershipInvite = pgTable(
	"MembershipInvite",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		token: varchar("token", { length: 64 }).notNull(),
		tokenHash: varchar("tokenHash", { length: 64 }).notNull(),
		userId: uuid("userId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		stripeCustomerId: varchar("stripeCustomerId", { length: 64 }),
		stripeCheckoutSessionId: varchar("stripeCheckoutSessionId", {
			length: 128,
		}),
		trialDaysOverride: integer("trialDaysOverride"),
		expiresAt: timestamp("expiresAt"),
		completedAt: timestamp("completedAt"),
		revokedAt: timestamp("revokedAt"),
		createdAt: timestamp("createdAt").notNull().defaultNow(),
		createdBy: uuid("createdBy").references(() => user.id, {
			onDelete: "set null",
		}),
	},
	(table) => ({
		tokenHashUnique: uniqueIndex("MembershipInvite_token_hash_unique").on(
			table.tokenHash,
		),
		tokenUnique: uniqueIndex("MembershipInvite_token_unique").on(table.token),
		userIdIdx: index("MembershipInvite_userId_idx").on(table.userId),
	}),
);

export type MembershipInvite = InferSelectModel<typeof membershipInvite>;

// Membership Subscriptions linked to Stripe
export const membershipSubscription = pgTable(
	"MembershipSubscription",
	{
		id: varchar("id", { length: 64 }).primaryKey().notNull(),
		userId: uuid("userId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		inviteId: uuid("inviteId").references(() => membershipInvite.id, {
			onDelete: "set null",
		}),
		stripeSubscriptionId: varchar("stripeSubscriptionId", {
			length: 64,
		}).notNull(),
		stripeCustomerId: varchar("stripeCustomerId", { length: 64 }).notNull(),
		stripeInvoiceId: varchar("stripeInvoiceId", { length: 64 }),
		stripeInvoiceUrl: text("stripeInvoiceUrl"),
		status: varchar("status", { length: 32 }).notNull(),
		tierId: varchar("tierId", { length: 32 }).notNull(),
		currentPeriodStart: timestamp("currentPeriodStart"),
		currentPeriodEnd: timestamp("currentPeriodEnd"),
		trialEnd: timestamp("trialEnd"),
		canceledAt: timestamp("canceledAt"),
		createdAt: timestamp("createdAt").notNull().defaultNow(),
		updatedAt: timestamp("updatedAt").notNull().defaultNow(),
	},
	(table) => ({
		userIdIdx: index("MembershipSubscription_userId_idx").on(table.userId),
		inviteIdIdx: index("MembershipSubscription_inviteId_idx").on(
			table.inviteId,
		),
		inviteIdUpdatedAtIdx: index(
			"MembershipSubscription_inviteId_updatedAt_idx",
		).on(table.inviteId, table.updatedAt),
		userIdUpdatedAtIdx: index("MembershipSubscription_userId_updatedAt_idx").on(
			table.userId,
			table.updatedAt,
		),
		stripeSubUnique: uniqueIndex("MembershipSubscription_stripeSub_unique").on(
			table.stripeSubscriptionId,
		),
		statusIdx: index("MembershipSubscription_status_idx").on(table.status),
		tierIdIdx: index("MembershipSubscription_tierId_idx").on(table.tierId),
	}),
);

export type MembershipSubscription = InferSelectModel<
	typeof membershipSubscription
>;

// Event RSVPs tracked locally for admin analytics
export const eventRsvp = pgTable(
	"EventRsvp",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		userId: uuid("userId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		eventExternalSource: varchar("eventExternalSource", {
			length: 64,
		}).notNull(),
		eventExternalRef: varchar("eventExternalRef", { length: 128 }).notNull(),
		rsvpedAt: timestamp("rsvpedAt").notNull().defaultNow(),
	},
	(table) => ({
		userEventUnique: uniqueIndex("EventRsvp_user_event_unique").on(
			table.userId,
			table.eventExternalSource,
			table.eventExternalRef,
		),
		eventIdx: index("EventRsvp_event_idx").on(
			table.eventExternalSource,
			table.eventExternalRef,
		),
	}),
);

export type EventRsvp = InferSelectModel<typeof eventRsvp>;

// Append-only log of events shown to users (via AI). Unlike EventRsvp
// this table allows duplicate (userId, event) pairs since each view is logged.
// jscpd:ignore-start
export const eventViewLog = pgTable(
	"EventViewLog",
	{
		id: uuid("id").notNull().defaultRandom().primaryKey(),
		userId: uuid("userId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		eventExternalSource: varchar("eventExternalSource", {
			length: 64,
		}).notNull(),
		eventExternalRef: varchar("eventExternalRef", { length: 128 }).notNull(),
		viewedAt: timestamp("viewedAt").notNull().defaultNow(),
	},
	(table) => ({
		eventIdx: index("EventViewLog_event_idx").on(
			table.eventExternalSource,
			table.eventExternalRef,
		),
		userViewedAtIdx: index("EventViewLog_user_viewedAt_idx").on(
			table.userId,
			table.viewedAt,
		),
	}),
);
// jscpd:ignore-end

export type EventViewLog = InferSelectModel<typeof eventViewLog>;

// Stripe Webhook Events for idempotency

export const emailStatusLog = pgTable(
	"EmailStatusLog",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		externalId: varchar("externalId", { length: 255 }),
		status: varchar("status", { length: 64 }).notNull(),
		metadata: jsonb("metadata").$type<Record<string, unknown> | null>(),
		createdAt: timestamp("createdAt").notNull().defaultNow(),
		lastUpdatedAt: timestamp("lastUpdatedAt").notNull().defaultNow(),
	},
	(table) => ({
		externalIdUnique: uniqueIndex("EmailStatusLog_externalId_unique")
			.on(table.externalId)
			.where(sql`${table.externalId} IS NOT NULL`),
		lastUpdatedAtIdx: index("EmailStatusLog_lastUpdatedAt_idx").on(
			table.lastUpdatedAt,
		),
	}),
);

export type EmailStatusLog = InferSelectModel<typeof emailStatusLog>;

export const introductionRequest = pgTable(
	"IntroductionRequest",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		requesterUserId: uuid("requesterUserId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		originalMessages: jsonb("originalMessages")
			.$type<Record<string, unknown>[]>()
			.notNull(),
		structuredCriteria: jsonb("structuredCriteria")
			.$type<Record<string, unknown>>()
			.notNull(),
		notes: text("notes"),
		createdAt: timestamp("createdAt").notNull().defaultNow(),
		updatedAt: timestamp("updatedAt").notNull().defaultNow(),
	},
	(table) => ({
		requesterCreatedAtIdx: index(
			"IntroductionRequest_requester_createdAt_idx",
		).on(table.requesterUserId, table.createdAt),
		createdAtIdx: index("IntroductionRequest_createdAt_idx").on(
			table.createdAt,
		),
	}),
);

export type IntroductionRequest = InferSelectModel<typeof introductionRequest>;

export const introduction = pgTable(
	"Introduction",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		requestId: uuid("requestId")
			.notNull()
			.references(() => introductionRequest.id, { onDelete: "cascade" }),
		createdByAdminId: uuid("createdByAdminId").references(() => user.id, {
			onDelete: "set null",
		}),
		user1Id: uuid("user1Id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		user2Id: uuid("user2Id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		aiIntro: text("aiIntro").notNull(),
		editedIntro: text("editedIntro").notNull(),
		user1EmailId: text("user1EmailId"),
		user2EmailId: text("user2EmailId"),
		createdAt: timestamp("createdAt").notNull().defaultNow(),
		promptVersion: integer("promptVersion").notNull().default(1),
	},
	(table) => ({
		pairOrderCheck: check(
			"Introduction_pair_order_check",
			sql`${table.user1Id} < ${table.user2Id}`,
		),
		pairUnique: uniqueIndex("Introduction_pair_unique").on(
			table.user1Id,
			table.user2Id,
		),
		requestIdIdx: index("Introduction_requestId_idx").on(table.requestId),
		user1IdIdx: index("Introduction_user1_idx").on(table.user1Id),
		user2IdIdx: index("Introduction_user2_idx").on(table.user2Id),
	}),
);

export type Introduction = InferSelectModel<typeof introduction>;

export const stripeWebhookEvent = pgTable(
	"StripeWebhookEvent",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		stripeEventId: varchar("stripeEventId", { length: 64 }).notNull(),
		eventType: varchar("eventType", { length: 64 }).notNull(),
		status: varchar("status", { length: 32 }).notNull().default("pending"),
		payload: jsonb("payload"),
		error: text("error"),
		processedAt: timestamp("processedAt"),
		createdAt: timestamp("createdAt").notNull().defaultNow(),
	},
	(table) => ({
		stripeEventIdUnique: uniqueIndex("StripeWebhookEvent_eventId_unique").on(
			table.stripeEventId,
		),
		statusIdx: index("StripeWebhookEvent_status_idx").on(table.status),
	}),
);

export const introductionConsentWorkflow = pgTable(
	"IntroductionConsentWorkflow",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		introductionRequestId: uuid("introductionRequestId")
			.notNull()
			.references(() => introductionRequest.id, { onDelete: "cascade" }),
		status: varchar("status", { length: 64 })
			.notNull()
			.default("queue_pending"),
		activeAttemptId: uuid("activeAttemptId"),
		introductionId: uuid("introductionId").references(() => introduction.id, {
			onDelete: "set null",
		}),
		requesterConnectionConfirmed: boolean("requesterConnectionConfirmed"),
		targetConnectionConfirmed: boolean("targetConnectionConfirmed"),
		requesterFeedbackStatus: varchar("requesterFeedbackStatus", { length: 32 })
			.notNull()
			.default("pending"),
		requesterFeedbackRating: integer("requesterFeedbackRating"),
		requesterFeedbackText: text("requesterFeedbackText"),
		requesterFeedbackSubmittedAt: timestamp("requesterFeedbackSubmittedAt"),
		targetFeedbackStatus: varchar("targetFeedbackStatus", { length: 32 })
			.notNull()
			.default("pending"),
		targetFeedbackRating: integer("targetFeedbackRating"),
		targetFeedbackText: text("targetFeedbackText"),
		targetFeedbackSubmittedAt: timestamp("targetFeedbackSubmittedAt"),
		followUpAttemptCount: integer("followUpAttemptCount").notNull().default(0),
		nextFollowUpAt: timestamp("nextFollowUpAt"),
		exhaustedAt: timestamp("exhaustedAt"),
		createdByAdminId: uuid("createdByAdminId").references(() => user.id, {
			onDelete: "set null",
		}),
		createdAt: timestamp("createdAt").notNull().defaultNow(),
		updatedAt: timestamp("updatedAt").notNull().defaultNow(),
	},
	(table) => ({
		requestIdIdx: index("IntroductionConsentWorkflow_requestId_idx").on(
			table.introductionRequestId,
		),
		statusFollowUpIdx: index(
			"IntroductionConsentWorkflow_status_followUp_idx",
		).on(table.status, table.nextFollowUpAt),
		activeAttemptIdIdx: index(
			"IntroductionConsentWorkflow_activeAttemptId_idx",
		).on(table.activeAttemptId),
		nonTerminalPerRequest: uniqueIndex(
			"IntroductionConsentWorkflow_nonTerminal_request_unique",
		)
			.on(table.introductionRequestId)
			.where(
				sql`${table.status} NOT IN ('feedback_received', 'closed_feedback_incomplete', 'queue_exhausted_admin_review', 'closed_no_response')`,
			),
	}),
);

export type IntroductionConsentWorkflow = InferSelectModel<
	typeof introductionConsentWorkflow
>;

export const introductionConsentAttempt = pgTable(
	"IntroductionConsentAttempt",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		workflowId: uuid("workflowId")
			.notNull()
			.references(() => introductionConsentWorkflow.id, {
				onDelete: "cascade",
			}),
		candidateUserId: uuid("candidateUserId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		position: integer("position").notNull(),
		status: varchar("status", { length: 64 }).notNull().default("queued"),
		aiIntro: text("aiIntro"),
		editedIntro: text("editedIntro"),
		requestedAt: timestamp("requestedAt"),
		fallbackRequestedAt: timestamp("fallbackRequestedAt"),
		respondedAt: timestamp("respondedAt"),
		timedOutAt: timestamp("timedOutAt"),
		expiresAt: timestamp("expiresAt"),
		sourceChannel: varchar("sourceChannel", { length: 32 }),
		responseChannel: varchar("responseChannel", { length: 32 }),
		responseText: text("responseText"),
		declineReason: varchar("declineReason", { length: 32 }),
		followUpAttemptCount: integer("followUpAttemptCount").notNull().default(0),
		nextFollowUpAt: timestamp("nextFollowUpAt"),
		attemptVersion: integer("attemptVersion").notNull().default(1),
		createdAt: timestamp("createdAt").notNull().defaultNow(),
		updatedAt: timestamp("updatedAt").notNull().defaultNow(),
	},
	(table) => ({
		workflowPositionUnique: uniqueIndex(
			"IntroductionConsentAttempt_workflow_position_unique",
		).on(table.workflowId, table.position),
		candidateStatusIdx: index(
			"IntroductionConsentAttempt_candidate_status_idx",
		).on(table.candidateUserId, table.status),
		statusExpiresAtIdx: index(
			"IntroductionConsentAttempt_status_expiresAt_idx",
		).on(table.status, table.expiresAt),
		workflowIdIdx: index("IntroductionConsentAttempt_workflowId_idx").on(
			table.workflowId,
		),
	}),
);

export type IntroductionConsentAttempt = InferSelectModel<
	typeof introductionConsentAttempt
>;

export const introductionFollowUpTask = pgTable(
	"IntroductionFollowUpTask",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		introductionId: uuid("introductionId").references(() => introduction.id, {
			onDelete: "set null",
		}),
		workflowId: uuid("workflowId").references(
			() => introductionConsentWorkflow.id,
			{ onDelete: "set null" },
		),
		participantUserId: uuid("participantUserId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		participantRole: varchar("participantRole", { length: 32 }).notNull(),
		taskType: varchar("taskType", { length: 64 }).notNull(),
		dueAt: timestamp("dueAt").notNull(),
		status: varchar("status", { length: 32 }).notNull().default("pending"),
		completedAt: timestamp("completedAt"),
		assignedAdminId: uuid("assignedAdminId").references(() => user.id, {
			onDelete: "set null",
		}),
		createdAt: timestamp("createdAt").notNull().defaultNow(),
	},
	(table) => ({
		statusDueAtIdx: index("IntroductionFollowUpTask_status_dueAt_idx").on(
			table.status,
			table.dueAt,
		),
		workflowIdIdx: index("IntroductionFollowUpTask_workflowId_idx").on(
			table.workflowId,
		),
		introductionIdIdx: index("IntroductionFollowUpTask_introductionId_idx").on(
			table.introductionId,
		),
		participantUserIdIdx: index(
			"IntroductionFollowUpTask_participantUserId_idx",
		).on(table.participantUserId),
		workflowParticipantTaskUnique: uniqueIndex(
			"IntroductionFollowUpTask_workflow_participant_taskType_unique",
		).on(table.workflowId, table.participantUserId, table.taskType),
	}),
);

export type IntroductionFollowUpTask = InferSelectModel<
	typeof introductionFollowUpTask
>;

export const templateConfiguration = pgTable(
	"TemplateConfiguration",
	{
		id: uuid("id").primaryKey().notNull().defaultRandom(),
		actionKey: varchar("actionKey", { length: 128 }).notNull(),
		contentSid: varchar("contentSid", { length: 64 }).notNull(),
		description: text("description"),
		createdAt: timestamp("createdAt").notNull().defaultNow(),
		updatedAt: timestamp("updatedAt").notNull().defaultNow(),
	},
	(table) => ({
		actionKeyUnique: uniqueIndex("TemplateConfiguration_actionKey_unique").on(
			table.actionKey,
		),
	}),
);

export type TemplateConfiguration = InferSelectModel<
	typeof templateConfiguration
>;
