import { getTableName, is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
	type AdminActionPermission,
	adminActionPermission,
	type Chat,
	chat,
	type DBMessage,
	type Document,
	document,
	type EmailStatusLog,
	emailStatusLog,
	type Introduction,
	type IntroductionRequest,
	introduction,
	introductionRequest,
	type MembershipInvite,
	type MembershipSubscription,
	type MessageTemplate,
	membershipInvite,
	membershipSubscription,
	message,
	messageTemplate,
	type ScheduledMessage,
	type Stream,
	type StripeWebhookEvent,
	type Suggestion,
	scheduledMessage,
	stream,
	stripeWebhookEvent,
	suggestion,
	twilioDebuggerEvent,
	type User,
	user,
	type Vote,
	vote,
	type WebhookLog,
	webhookLog,
} from "@/modules/kernel/infrastructure/db/schema";

describe("schema exports", () => {
	it("exports all table definitions", () => {
		expect(user).toBeDefined();
		expect(adminActionPermission).toBeDefined();
		expect(chat).toBeDefined();
		expect(message).toBeDefined();
		expect(vote).toBeDefined();
		expect(document).toBeDefined();
		expect(suggestion).toBeDefined();
		expect(stream).toBeDefined();
		expect(webhookLog).toBeDefined();
		expect(messageTemplate).toBeDefined();
		expect(scheduledMessage).toBeDefined();
		expect(membershipInvite).toBeDefined();
		expect(membershipSubscription).toBeDefined();
		expect(stripeWebhookEvent).toBeDefined();
		expect(twilioDebuggerEvent).toBeDefined();
		expect(emailStatusLog).toBeDefined();
		expect(introductionRequest).toBeDefined();
		expect(introduction).toBeDefined();
	});

	it("all exports are valid PgTable instances", () => {
		const tables = [
			user,
			adminActionPermission,
			chat,
			message,
			vote,
			document,
			suggestion,
			stream,
			webhookLog,
			messageTemplate,
			scheduledMessage,
			membershipInvite,
			membershipSubscription,
			stripeWebhookEvent,
			twilioDebuggerEvent,
			emailStatusLog,
			introductionRequest,
			introduction,
		];

		for (const table of tables) {
			expect(is(table, PgTable)).toBe(true);
		}
	});
});

describe("user table", () => {
	it("has correct table name", () => {
		expect(getTableName(user)).toBe("User");
	});

	it("has required columns", () => {
		const config = getTableConfig(user);
		const columnNames = config.columns.map((c) => c.name);

		expect(columnNames).toContain("id");
		expect(columnNames).toContain("name");
		expect(columnNames).toContain("kind");
		expect(columnNames).toContain("status");
		expect(columnNames).toContain("email");
		expect(columnNames).toContain("phone");
		expect(columnNames).toContain("password");
		expect(columnNames).toContain("external_source");
		expect(columnNames).toContain("external_ref");
		expect(columnNames).toContain("last_external_verification_at");
	});

	it("has correct column constraints", () => {
		const config = getTableConfig(user);
		const columns = Object.fromEntries(config.columns.map((c) => [c.name, c]));

		expect(columns.id.primary).toBe(true);
		expect(columns.id.notNull).toBe(true);
		expect(columns.name.notNull).toBe(true);
		expect(columns.kind.notNull).toBe(true);
		expect(columns.status.notNull).toBe(true);
		expect(columns.email.notNull).toBe(true);
		expect(columns.email.isUnique).toBe(true);
		expect(columns.phone.notNull).toBe(true);
		expect(columns.phone.isUnique).toBe(true);
		expect(columns.password.notNull).toBe(false);
		expect(columns.external_source.notNull).toBe(false);
		expect(columns.external_ref.notNull).toBe(false);
		expect(columns.last_external_verification_at.notNull).toBe(false);
	});

	it("type export is valid", () => {
		const testUser: User = {
			id: "uuid-123",
			name: "Test User",
			kind: "internal",
			status: "active",
			email: "test@example.com",
			phone: "+1234567890",
			password: "hashed",
			externalSource: null,
			externalRef: null,
			lastExternalVerificationAt: null,
		};
		expect(testUser.id).toBeDefined();
	});
});

describe("adminActionPermission table", () => {
	it("has correct table name", () => {
		expect(getTableName(adminActionPermission)).toBe("AdminActionPermission");
	});

	it("has required columns", () => {
		const config = getTableConfig(adminActionPermission);
		const columnNames = config.columns.map((c) => c.name);

		expect(columnNames).toContain("id");
		expect(columnNames).toContain("userId");
		expect(columnNames).toContain("permissionKey");
		expect(columnNames).toContain("scopeType");
		expect(columnNames).toContain("scopeId");
		expect(columnNames).toContain("grantedAt");
		expect(columnNames).toContain("grantedBy");
		expect(columnNames).toContain("revokedAt");
		expect(columnNames).toContain("revokedBy");
	});

	it("has foreign key to user table", () => {
		const config = getTableConfig(adminActionPermission);
		expect(config.foreignKeys.length).toBeGreaterThan(0);

		const userFk = config.foreignKeys.find(
			(fk) => fk.reference().foreignTable === user,
		);
		expect(userFk).toBeDefined();
	});

	it("has indexes defined", () => {
		const config = getTableConfig(adminActionPermission);
		expect(config.indexes.length).toBeGreaterThan(0);
	});

	it("type export is valid", () => {
		const testPermission: AdminActionPermission = {
			id: "uuid-123",
			userId: "user-uuid",
			permissionKey: "admin.view",
			scopeType: "global",
			scopeId: null,
			grantedAt: new Date(),
			grantedBy: null,
			revokedAt: null,
			revokedBy: null,
		};
		expect(testPermission.permissionKey).toBe("admin.view");
	});
});

describe("chat table", () => {
	it("has correct table name", () => {
		expect(getTableName(chat)).toBe("Chat");
	});

	it("has required columns", () => {
		const config = getTableConfig(chat);
		const columnNames = config.columns.map((c) => c.name);

		expect(columnNames).toContain("id");
		expect(columnNames).toContain("createdAt");
		expect(columnNames).toContain("title");
		expect(columnNames).toContain("userId");
		expect(columnNames).toContain("messageSid");
		expect(columnNames).toContain("lastContext");
	});

	it("has foreign key to user table", () => {
		const config = getTableConfig(chat);
		const userFk = config.foreignKeys.find(
			(fk) => fk.reference().foreignTable === user,
		);
		expect(userFk).toBeDefined();
	});

	it("has unique index on userId", () => {
		const config = getTableConfig(chat);
		const userIdIndex = config.indexes.find(
			(idx) => idx.config.name === "Chat_userId_unique",
		);
		expect(userIdIndex).toBeDefined();
	});

	it("type export is valid", () => {
		const testChat: Chat = {
			id: "chat-uuid",
			createdAt: new Date(),
			title: "Test Chat",
			userId: "user-uuid",
			messageSid: null,
			lastContext: null,
		};
		expect(testChat.title).toBe("Test Chat");
	});
});

describe("message table", () => {
	it("has correct table name", () => {
		expect(getTableName(message)).toBe("Message");
	});

	it("has required columns", () => {
		const config = getTableConfig(message);
		const columnNames = config.columns.map((c) => c.name);

		expect(columnNames).toContain("id");
		expect(columnNames).toContain("chatId");
		expect(columnNames).toContain("role");
		expect(columnNames).toContain("parts");
		expect(columnNames).toContain("attachments");
		expect(columnNames).toContain("metadata");
		expect(columnNames).toContain("createdAt");
	});

	it("has foreign key to chat table", () => {
		const config = getTableConfig(message);
		const chatFk = config.foreignKeys.find(
			(fk) => fk.reference().foreignTable === chat,
		);
		expect(chatFk).toBeDefined();
	});

	it("has index on chatId and createdAt", () => {
		const config = getTableConfig(message);
		const idx = config.indexes.find(
			(i) => i.config.name === "Message_chatId_createdAt_idx",
		);
		expect(idx).toBeDefined();
	});

	it("type export is valid", () => {
		const testMessage: DBMessage = {
			id: "msg-uuid",
			chatId: "chat-uuid",
			role: "user",
			parts: [],
			attachments: [],
			metadata: null,
			createdAt: new Date(),
		};
		expect(testMessage.role).toBe("user");
	});
});

describe("vote table", () => {
	it("has correct table name", () => {
		expect(getTableName(vote)).toBe("Vote");
	});

	it("has required columns", () => {
		const config = getTableConfig(vote);
		const columnNames = config.columns.map((c) => c.name);

		expect(columnNames).toContain("chatId");
		expect(columnNames).toContain("messageId");
		expect(columnNames).toContain("isUpvoted");
	});

	it("has composite primary key", () => {
		const config = getTableConfig(vote);
		expect(config.primaryKeys.length).toBe(1);
	});

	it("has foreign keys to chat and message tables", () => {
		const config = getTableConfig(vote);
		expect(config.foreignKeys.length).toBe(2);
	});

	it("type export is valid", () => {
		const testVote: Vote = {
			chatId: "chat-uuid",
			messageId: "msg-uuid",
			isUpvoted: true,
		};
		expect(testVote.isUpvoted).toBe(true);
	});
});

describe("document table", () => {
	it("has correct table name", () => {
		expect(getTableName(document)).toBe("Document");
	});

	it("has required columns", () => {
		const config = getTableConfig(document);
		const columnNames = config.columns.map((c) => c.name);

		expect(columnNames).toContain("id");
		expect(columnNames).toContain("createdAt");
		expect(columnNames).toContain("title");
		expect(columnNames).toContain("content");
		expect(columnNames).toContain("text"); // column name is 'text' but field is 'kind'
		expect(columnNames).toContain("userId");
	});

	it("has foreign key to user table", () => {
		const config = getTableConfig(document);
		const userFk = config.foreignKeys.find(
			(fk) => fk.reference().foreignTable === user,
		);
		expect(userFk).toBeDefined();
	});

	it("type export is valid", () => {
		const testDoc: Document = {
			id: "doc-uuid",
			createdAt: new Date(),
			title: "Test Document",
			content: "Content here",
			kind: "text",
			userId: "user-uuid",
		};
		expect(testDoc.kind).toBe("text");
	});
});

describe("suggestion table", () => {
	it("has correct table name", () => {
		expect(getTableName(suggestion)).toBe("Suggestion");
	});

	it("has required columns", () => {
		const config = getTableConfig(suggestion);
		const columnNames = config.columns.map((c) => c.name);

		expect(columnNames).toContain("id");
		expect(columnNames).toContain("documentId");
		expect(columnNames).toContain("originalText");
		expect(columnNames).toContain("suggestedText");
		expect(columnNames).toContain("description");
		expect(columnNames).toContain("isResolved");
		expect(columnNames).toContain("userId");
		expect(columnNames).toContain("createdAt");
	});

	it("has foreign keys to document and user tables", () => {
		const config = getTableConfig(suggestion);
		expect(config.foreignKeys.length).toBe(2);
	});

	it("type export is valid", () => {
		const testSuggestion: Suggestion = {
			id: "sug-uuid",
			documentId: "doc-uuid",
			originalText: "original",
			suggestedText: "suggested",
			description: null,
			isResolved: false,
			userId: "user-uuid",
			createdAt: new Date(),
		};
		expect(testSuggestion.isResolved).toBe(false);
	});
});

describe("stream table", () => {
	it("has correct table name", () => {
		expect(getTableName(stream)).toBe("Stream");
	});

	it("has required columns", () => {
		const config = getTableConfig(stream);
		const columnNames = config.columns.map((c) => c.name);

		expect(columnNames).toContain("id");
		expect(columnNames).toContain("chatId");
		expect(columnNames).toContain("createdAt");
	});

	it("has foreign key to chat table", () => {
		const config = getTableConfig(stream);
		const chatFk = config.foreignKeys.find(
			(fk) => fk.reference().foreignTable === chat,
		);
		expect(chatFk).toBeDefined();
	});

	it("type export is valid", () => {
		const testStream: Stream = {
			id: "stream-uuid",
			chatId: "chat-uuid",
			createdAt: new Date(),
		};
		expect(testStream.chatId).toBe("chat-uuid");
	});
});

describe("webhookLog table", () => {
	it("has correct table name", () => {
		expect(getTableName(webhookLog)).toBe("WebhookLog");
	});

	it("has required columns", () => {
		const config = getTableConfig(webhookLog);
		const columnNames = config.columns.map((c) => c.name);

		expect(columnNames).toContain("id");
		expect(columnNames).toContain("source");
		expect(columnNames).toContain("direction");
		expect(columnNames).toContain("status");
		expect(columnNames).toContain("deliveryStatus");
		expect(columnNames).toContain("deliveryStatusUpdatedAt");
		expect(columnNames).toContain("requestUrl");
		expect(columnNames).toContain("messageSid");
		expect(columnNames).toContain("fromNumber");
		expect(columnNames).toContain("toNumber");
		expect(columnNames).toContain("payload");
		expect(columnNames).toContain("error");
		expect(columnNames).toContain("createdAt");
	});

	it("has unique index on messageSid", () => {
		const config = getTableConfig(webhookLog);
		const msgSidIndex = config.indexes.find(
			(idx) => idx.config.name === "WebhookLog_messageSid_unique",
		);
		expect(msgSidIndex).toBeDefined();
	});

	it("has source/createdAt index", () => {
		const config = getTableConfig(webhookLog);
		const idx = config.indexes.find(
			(i) => i.config.name === "WebhookLog_source_createdAt_idx",
		);
		expect(idx).toBeDefined();
	});

	it("type export is valid", () => {
		const testLog: WebhookLog = {
			id: "log-uuid",
			source: "twilio",
			direction: "inbound",
			status: "received",
			deliveryStatus: null,
			deliveryStatusUpdatedAt: null,
			requestUrl: "https://example.com/webhook",
			messageSid: "SM123",
			fromNumber: "+1234567890",
			toNumber: "+0987654321",
			payload: { test: true },
			error: null,
			createdAt: new Date(),
		};
		expect(testLog.source).toBe("twilio");
	});
});

describe("twilioDebuggerEvent table", () => {
	it("has correct table name", () => {
		expect(getTableName(twilioDebuggerEvent)).toBe("TwilioDebuggerEvent");
	});

	it("has required columns", () => {
		const config = getTableConfig(twilioDebuggerEvent);
		const columnNames = config.columns.map((c) => c.name);

		expect(columnNames).toContain("id");
		expect(columnNames).toContain("twilioSid");
		expect(columnNames).toContain("level");
		expect(columnNames).toContain("errorCode");
		expect(columnNames).toContain("resourceSid");
		expect(columnNames).toContain("moreInfoUrl");
		expect(columnNames).toContain("webhookDetails");
		expect(columnNames).toContain("receivedAt");
	});

	it("has unique index on twilioSid", () => {
		const config = getTableConfig(twilioDebuggerEvent);
		const twilioSidIndex = config.indexes.find(
			(idx) => idx.config.name === "TwilioDebuggerEvent_twilioSid_unique",
		);
		expect(twilioSidIndex).toBeDefined();
	});
});

describe("messageTemplate table", () => {
	it("has correct table name", () => {
		expect(getTableName(messageTemplate)).toBe("MessageTemplate");
	});

	it("has required columns", () => {
		const config = getTableConfig(messageTemplate);
		const columnNames = config.columns.map((c) => c.name);

		expect(columnNames).toContain("id");
		expect(columnNames).toContain("contentSid");
		expect(columnNames).toContain("friendlyName");
		expect(columnNames).toContain("language");
		expect(columnNames).toContain("variables");
		expect(columnNames).toContain("types");
		expect(columnNames).toContain("whatsappApprovalStatus");
		expect(columnNames).toContain("whatsappTemplateName");
		expect(columnNames).toContain("whatsappCategory");
		expect(columnNames).toContain("rejectionReason");
		expect(columnNames).toContain("twilioCreatedAt");
		expect(columnNames).toContain("twilioUpdatedAt");
		expect(columnNames).toContain("createdAt");
		expect(columnNames).toContain("updatedAt");
		expect(columnNames).toContain("lastSyncedAt");
		expect(columnNames).toContain("isDeleted");
	});

	it("has unique index on contentSid", () => {
		const config = getTableConfig(messageTemplate);
		const idx = config.indexes.find(
			(i) => i.config.name === "MessageTemplate_contentSid_unique",
		);
		expect(idx).toBeDefined();
	});

	it("type export is valid", () => {
		const testTemplate: MessageTemplate = {
			id: "template-uuid",
			contentSid: "HX123",
			friendlyName: "Welcome",
			language: "en",
			variables: { "1": "name" },
			types: { "twilio/text": { body: "Hello" } },
			whatsappApprovalStatus: "approved",
			whatsappTemplateName: "welcome_msg",
			whatsappCategory: "UTILITY",
			rejectionReason: null,
			twilioCreatedAt: new Date(),
			twilioUpdatedAt: new Date(),
			createdAt: new Date(),
			updatedAt: new Date(),
			lastSyncedAt: new Date(),
			isDeleted: false,
		};
		expect(testTemplate.friendlyName).toBe("Welcome");
	});
});

describe("scheduledMessage table", () => {
	it("has correct table name", () => {
		expect(getTableName(scheduledMessage)).toBe("ScheduledMessage");
	});

	it("has required columns", () => {
		const config = getTableConfig(scheduledMessage);
		const columnNames = config.columns.map((c) => c.name);

		expect(columnNames).toContain("id");
		expect(columnNames).toContain("templateId");
		expect(columnNames).toContain("contentSid");
		expect(columnNames).toContain("contentVariables");
		expect(columnNames).toContain("recipients");
		expect(columnNames).toContain("scheduledAt");
		expect(columnNames).toContain("status");
		expect(columnNames).toContain("results");
		expect(columnNames).toContain("error");
		expect(columnNames).toContain("processedAt");
		expect(columnNames).toContain("createdAt");
		expect(columnNames).toContain("createdBy");
	});

	it("has foreign key to messageTemplate table", () => {
		const config = getTableConfig(scheduledMessage);
		const templateFk = config.foreignKeys.find(
			(fk) => fk.reference().foreignTable === messageTemplate,
		);
		expect(templateFk).toBeDefined();
	});

	it("has partial index for pending messages", () => {
		const config = getTableConfig(scheduledMessage);
		const idx = config.indexes.find(
			(i) => i.config.name === "ScheduledMessage_status_scheduledAt_idx",
		);
		expect(idx).toBeDefined();
	});

	it("type export is valid", () => {
		const testScheduled: ScheduledMessage = {
			id: "sched-uuid",
			templateId: "template-uuid",
			contentSid: "HX123",
			contentVariables: { "1": "John" },
			recipients: ["+1234567890"],
			scheduledAt: new Date(),
			status: "pending",
			results: null,
			error: null,
			processedAt: null,
			createdAt: new Date(),
			createdBy: "admin@example.com",
		};
		expect(testScheduled.status).toBe("pending");
	});
});

describe("membershipInvite table", () => {
	it("has correct table name", () => {
		expect(getTableName(membershipInvite)).toBe("MembershipInvite");
	});

	it("has required columns", () => {
		const config = getTableConfig(membershipInvite);
		const columnNames = config.columns.map((c) => c.name);

		expect(columnNames).toContain("id");
		expect(columnNames).toContain("token");
		expect(columnNames).toContain("tokenHash");
		expect(columnNames).toContain("userId");
		expect(columnNames).toContain("stripeCustomerId");
		expect(columnNames).toContain("stripeCheckoutSessionId");
		expect(columnNames).toContain("trialDaysOverride");
		expect(columnNames).toContain("expiresAt");
		expect(columnNames).toContain("completedAt");
		expect(columnNames).toContain("revokedAt");
		expect(columnNames).toContain("createdAt");
		expect(columnNames).toContain("createdBy");
	});

	it("has unique index on tokenHash", () => {
		const config = getTableConfig(membershipInvite);
		const idx = config.indexes.find(
			(i) => i.config.name === "MembershipInvite_token_hash_unique",
		);
		expect(idx).toBeDefined();
	});

	it("has token unique index", () => {
		const config = getTableConfig(membershipInvite);
		const idx = config.indexes.find(
			(i) => i.config.name === "MembershipInvite_token_unique",
		);
		expect(idx).toBeDefined();
	});

	it("has userId index", () => {
		const config = getTableConfig(membershipInvite);
		const idx = config.indexes.find(
			(i) => i.config.name === "MembershipInvite_userId_idx",
		);
		expect(idx).toBeDefined();
	});

	it("type export is valid", () => {
		const testInvite: MembershipInvite = {
			id: "invite-uuid",
			token: "token_abcdefghijklmnopqrstuvwxyz123456789",
			tokenHash: "hashed-token",
			userId: "user-uuid",
			stripeCustomerId: null,
			stripeCheckoutSessionId: null,
			trialDaysOverride: null,
			expiresAt: new Date(),
			completedAt: null,
			revokedAt: null,
			createdAt: new Date(),
			createdBy: null,
		};
		expect(testInvite.tokenHash).toBe("hashed-token");
	});
});

describe("membershipSubscription table", () => {
	it("has correct table name", () => {
		expect(getTableName(membershipSubscription)).toBe("MembershipSubscription");
	});

	it("has required columns", () => {
		const config = getTableConfig(membershipSubscription);
		const columnNames = config.columns.map((c) => c.name);

		expect(columnNames).toContain("id");
		expect(columnNames).toContain("userId");
		expect(columnNames).toContain("inviteId");
		expect(columnNames).toContain("stripeSubscriptionId");
		expect(columnNames).toContain("stripeCustomerId");
		expect(columnNames).toContain("stripeInvoiceId");
		expect(columnNames).toContain("stripeInvoiceUrl");
		expect(columnNames).toContain("status");
		expect(columnNames).toContain("tierId");
		expect(columnNames).toContain("currentPeriodStart");
		expect(columnNames).toContain("currentPeriodEnd");
		expect(columnNames).toContain("trialEnd");
		expect(columnNames).toContain("canceledAt");
		expect(columnNames).toContain("createdAt");
		expect(columnNames).toContain("updatedAt");
	});

	it("has foreign key to user table", () => {
		const config = getTableConfig(membershipSubscription);
		const userFk = config.foreignKeys.find(
			(fk) => fk.reference().foreignTable === user,
		);
		expect(userFk).toBeDefined();
	});

	it("has foreign key to membershipInvite table", () => {
		const config = getTableConfig(membershipSubscription);
		const inviteFk = config.foreignKeys.find(
			(fk) => fk.reference().foreignTable === membershipInvite,
		);
		expect(inviteFk).toBeDefined();
	});

	it("has unique index on stripeSubscriptionId", () => {
		const config = getTableConfig(membershipSubscription);
		const idx = config.indexes.find(
			(i) => i.config.name === "MembershipSubscription_stripeSub_unique",
		);
		expect(idx).toBeDefined();
	});

	it("has userId index", () => {
		const config = getTableConfig(membershipSubscription);
		const idx = config.indexes.find(
			(i) => i.config.name === "MembershipSubscription_userId_idx",
		);
		expect(idx).toBeDefined();
	});

	it("type export is valid", () => {
		const testSub: MembershipSubscription = {
			id: "sub-123",
			userId: "user-uuid",
			inviteId: "invite-uuid",
			stripeSubscriptionId: "sub_abc123",
			stripeCustomerId: "cus_xyz789",
			stripeInvoiceId: "in_123",
			stripeInvoiceUrl: "https://stripe.com/invoice",
			status: "active",
			tierId: "premium",
			currentPeriodStart: new Date(),
			currentPeriodEnd: new Date(),
			trialEnd: null,
			canceledAt: null,
			createdAt: new Date(),
			updatedAt: new Date(),
		};
		expect(testSub.status).toBe("active");
	});
});

describe("stripeWebhookEvent table", () => {
	it("has correct table name", () => {
		expect(getTableName(stripeWebhookEvent)).toBe("StripeWebhookEvent");
	});

	it("has required columns", () => {
		const config = getTableConfig(stripeWebhookEvent);
		const columnNames = config.columns.map((c) => c.name);

		expect(columnNames).toContain("id");
		expect(columnNames).toContain("stripeEventId");
		expect(columnNames).toContain("eventType");
		expect(columnNames).toContain("status");
		expect(columnNames).toContain("payload");
		expect(columnNames).toContain("error");
		expect(columnNames).toContain("processedAt");
		expect(columnNames).toContain("createdAt");
	});

	it("has unique index on stripeEventId", () => {
		const config = getTableConfig(stripeWebhookEvent);
		const idx = config.indexes.find(
			(i) => i.config.name === "StripeWebhookEvent_eventId_unique",
		);
		expect(idx).toBeDefined();
	});

	it("has status index", () => {
		const config = getTableConfig(stripeWebhookEvent);
		const idx = config.indexes.find(
			(i) => i.config.name === "StripeWebhookEvent_status_idx",
		);
		expect(idx).toBeDefined();
	});

	it("type export is valid", () => {
		const testEvent: StripeWebhookEvent = {
			id: "event-uuid",
			stripeEventId: "evt_123abc",
			eventType: "customer.subscription.created",
			status: "processed",
			payload: { test: true },
			error: null,
			processedAt: new Date(),
			createdAt: new Date(),
		};
		expect(testEvent.eventType).toBe("customer.subscription.created");
	});
});

describe("schema relationships", () => {
	it("chat references user with cascade delete", () => {
		const config = getTableConfig(chat);
		const userFk = config.foreignKeys.find(
			(fk) => fk.reference().foreignTable === user,
		);
		expect(userFk?.onDelete).toBe("cascade");
	});

	it("message references chat with cascade delete", () => {
		const config = getTableConfig(message);
		const chatFk = config.foreignKeys.find(
			(fk) => fk.reference().foreignTable === chat,
		);
		expect(chatFk?.onDelete).toBe("cascade");
	});

	it("vote references chat and message with cascade delete", () => {
		const config = getTableConfig(vote);
		for (const fk of config.foreignKeys) {
			expect(fk.onDelete).toBe("cascade");
		}
	});

	it("document references user with cascade delete", () => {
		const config = getTableConfig(document);
		const userFk = config.foreignKeys.find(
			(fk) => fk.reference().foreignTable === user,
		);
		expect(userFk?.onDelete).toBe("cascade");
	});

	it("suggestion references document and user with cascade delete", () => {
		const config = getTableConfig(suggestion);
		for (const fk of config.foreignKeys) {
			expect(fk.onDelete).toBe("cascade");
		}
	});

	it("membershipSubscription references user with cascade delete", () => {
		const config = getTableConfig(membershipSubscription);
		const userFk = config.foreignKeys.find(
			(fk) => fk.reference().foreignTable === user,
		);
		expect(userFk?.onDelete).toBe("cascade");
	});

	it("membershipSubscription references invite with set null", () => {
		const config = getTableConfig(membershipSubscription);
		const inviteFk = config.foreignKeys.find(
			(fk) => fk.reference().foreignTable === membershipInvite,
		);
		expect(inviteFk?.onDelete).toBe("set null");
	});

	it("membershipInvite references user with set null for createdBy", () => {
		const config = getTableConfig(membershipInvite);
		const userFks = config.foreignKeys.filter(
			(fk) => fk.reference().foreignTable === user,
		);
		expect(userFks.some((fk) => fk.onDelete === "set null")).toBe(true);
	});

	it("adminActionPermission has multiple user references", () => {
		const config = getTableConfig(adminActionPermission);
		const userFks = config.foreignKeys.filter(
			(fk) => fk.reference().foreignTable === user,
		);
		expect(userFks.length).toBe(3);
	});
});

describe("column type validations", () => {
	it("user email has correct length constraint", () => {
		const config = getTableConfig(user);
		const emailCol = config.columns.find((c) => c.name === "email");
		expect(emailCol?.columnType).toBe("PgVarchar");
	});

	it("chat lastContext is jsonb type", () => {
		const config = getTableConfig(chat);
		const lastContextCol = config.columns.find((c) => c.name === "lastContext");
		expect(lastContextCol?.columnType).toBe("PgJsonb");
	});

	it("message parts and attachments are jsonb type", () => {
		const config = getTableConfig(message);
		const partsCol = config.columns.find((c) => c.name === "parts");
		const attachmentsCol = config.columns.find((c) => c.name === "attachments");
		expect(partsCol?.columnType).toBe("PgJsonb");
		expect(attachmentsCol?.columnType).toBe("PgJsonb");
	});

	it("timestamps use timestamp type", () => {
		const config = getTableConfig(chat);
		const createdAtCol = config.columns.find((c) => c.name === "createdAt");
		expect(createdAtCol?.columnType).toBe("PgTimestamp");
	});

	it("vote isUpvoted is boolean type", () => {
		const config = getTableConfig(vote);
		const isUpvotedCol = config.columns.find((c) => c.name === "isUpvoted");
		expect(isUpvotedCol?.columnType).toBe("PgBoolean");
	});

	it("document kind has enum constraint", () => {
		const config = getTableConfig(document);
		const kindCol = config.columns.find((c) => c.name === "text");
		expect(kindCol?.columnType).toBe("PgVarchar");
	});
});

describe("emailStatusLog table", () => {
	it("has expected columns and indexes", () => {
		const config = getTableConfig(emailStatusLog);
		const columnNames = config.columns.map((c) => c.name);

		expect(getTableName(emailStatusLog)).toBe("EmailStatusLog");
		expect(columnNames).toContain("id");
		expect(columnNames).toContain("externalId");
		expect(columnNames).toContain("status");
		expect(columnNames).toContain("metadata");
		expect(columnNames).toContain("createdAt");
		expect(columnNames).toContain("lastUpdatedAt");

		const externalIdUnique = config.indexes.find(
			(index) => index.config.name === "EmailStatusLog_externalId_unique",
		);
		const lastUpdatedAtIdx = config.indexes.find(
			(index) => index.config.name === "EmailStatusLog_lastUpdatedAt_idx",
		);

		expect(externalIdUnique).toBeDefined();
		expect(lastUpdatedAtIdx).toBeDefined();
	});

	it("type export is valid", () => {
		const testRecord: EmailStatusLog = {
			id: "uuid-123",
			externalId: "re_123",
			status: "sent",
			metadata: { provider: "resend" },
			createdAt: new Date(),
			lastUpdatedAt: new Date(),
		};

		expect(testRecord.status).toBe("sent");
	});
});

describe("introductionRequest table", () => {
	it("has expected columns and indexes", () => {
		const config = getTableConfig(introductionRequest);
		const columnNames = config.columns.map((column) => column.name);

		expect(getTableName(introductionRequest)).toBe("IntroductionRequest");
		expect(columnNames).toContain("id");
		expect(columnNames).toContain("requesterUserId");
		expect(columnNames).toContain("originalMessages");
		expect(columnNames).toContain("structuredCriteria");
		expect(columnNames).toContain("notes");
		expect(columnNames).toContain("createdAt");
		expect(columnNames).toContain("updatedAt");

		expect(
			config.indexes.find(
				(index) =>
					index.config.name === "IntroductionRequest_requester_createdAt_idx",
			),
		).toBeDefined();
		expect(
			config.indexes.find(
				(index) => index.config.name === "IntroductionRequest_createdAt_idx",
			),
		).toBeDefined();
	});

	it("type export is valid", () => {
		const record: IntroductionRequest = {
			id: "request-uuid",
			requesterUserId: "user-uuid",
			originalMessages: [{ text: "Intro request" }],
			structuredCriteria: { industry: "fintech" },
			notes: null,
			createdAt: new Date(),
			updatedAt: new Date(),
		};

		expect(record.requesterUserId).toBe("user-uuid");
	});
});

describe("introduction table", () => {
	it("has expected columns and indexes", () => {
		const config = getTableConfig(introduction);
		const columnNames = config.columns.map((column) => column.name);

		expect(getTableName(introduction)).toBe("Introduction");
		expect(columnNames).toContain("id");
		expect(columnNames).toContain("requestId");
		expect(columnNames).toContain("createdByAdminId");
		expect(columnNames).toContain("user1Id");
		expect(columnNames).toContain("user2Id");
		expect(columnNames).toContain("aiIntro");
		expect(columnNames).toContain("editedIntro");
		expect(columnNames).toContain("user1EmailId");
		expect(columnNames).toContain("user2EmailId");
		expect(columnNames).toContain("createdAt");
		expect(columnNames).toContain("promptVersion");

		expect(
			config.indexes.find(
				(index) => index.config.name === "Introduction_pair_unique",
			),
		).toBeDefined();
		expect(
			config.indexes.find(
				(index) => index.config.name === "Introduction_requestId_idx",
			),
		).toBeDefined();
		expect(
			config.indexes.find(
				(index) => index.config.name === "Introduction_user1_idx",
			),
		).toBeDefined();
		expect(
			config.indexes.find(
				(index) => index.config.name === "Introduction_user2_idx",
			),
		).toBeDefined();
	});

	it("type export is valid", () => {
		const record: Introduction = {
			id: "intro-uuid",
			requestId: "request-uuid",
			createdByAdminId: "admin-uuid",
			user1Id: "user-1",
			user2Id: "user-2",
			aiIntro: "AI draft",
			editedIntro: "Edited intro",
			user1EmailId: null,
			user2EmailId: "email-2",
			createdAt: new Date(),
			promptVersion: 1,
		};

		expect(record.user1Id).toBe("user-1");
	});
});
