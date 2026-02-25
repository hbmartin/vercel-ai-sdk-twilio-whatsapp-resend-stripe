import { describe, expect, it, vi } from "vitest";
import { asMessageSid } from "@/modules/kernel/domain/ids";
import type { E164PhoneNumber } from "@/modules/kernel/domain/phone";
import type { WebhookLogRepository } from "@/modules/webhooks";
import {
	saveOutboundWebhookLog,
	saveProcessingErrorLog,
	saveSendFailedLog,
	saveTypingFailedLog,
	saveWebhookLog,
	updateWebhookProcessingStatus,
} from "@/modules/whatsapp/application/use-cases/whatsapp-webhook/webhook-logging";
import { sourceLabel } from "@/modules/whatsapp/domain/inbound-message";
import type { WhatsAppNumber } from "@/modules/whatsapp/domain/whatsapp-utils";

const buildWebhookLogRepository = (
	overrides: Partial<WebhookLogRepository> = {},
): WebhookLogRepository => ({
	getByMessageSid: vi.fn().mockResolvedValue(null),
	getDeliveryStatus: vi.fn().mockResolvedValue(null),
	createPending: vi.fn().mockResolvedValue({ outcome: "created", id: "log-1" }),
	tryClaimForProcessing: vi.fn().mockResolvedValue({ claimed: true }),
	upsertByMessageSid: vi.fn().mockResolvedValue(null),
	updateDeliveryStatus: vi.fn().mockResolvedValue({ previousStatus: null }),
	findStuckDeliveryStatuses: vi.fn().mockResolvedValue([]),
	countByDeliveryStatus: vi.fn().mockResolvedValue({}),
	save: vi.fn().mockResolvedValue(undefined),
	...overrides,
});

describe("webhook-logging", () => {
	describe("updateWebhookProcessingStatus", () => {
		it("calls upsertByMessageSid with correct params", async () => {
			const repo = buildWebhookLogRepository({
				upsertByMessageSid: vi.fn().mockResolvedValue({ id: "log-1" }),
			});
			const messageSid = asMessageSid("SM00000000000000000000000000000001");

			const result = await updateWebhookProcessingStatus({
				webhookLogRepository: repo,
				messageSid,
				status: "processing",
				requestUrl: "https://example.com/webhook",
			});

			expect(result).toBe(true);
			expect(repo.upsertByMessageSid).toHaveBeenCalledWith({
				source: sourceLabel,
				messageSid,
				status: "processing",
				requestUrl: "https://example.com/webhook",
				error: null,
			});
		});

		it("returns false when upsert returns null", async () => {
			const repo = buildWebhookLogRepository({
				upsertByMessageSid: vi.fn().mockResolvedValue(null),
			});

			const result = await updateWebhookProcessingStatus({
				webhookLogRepository: repo,
				messageSid: asMessageSid("SM00000000000000000000000000000001"),
				status: "processed",
			});

			expect(result).toBe(false);
		});

		it("passes error when provided", async () => {
			const repo = buildWebhookLogRepository({
				upsertByMessageSid: vi.fn().mockResolvedValue({ id: "log-1" }),
			});

			await updateWebhookProcessingStatus({
				webhookLogRepository: repo,
				messageSid: asMessageSid("SM00000000000000000000000000000001"),
				status: "processing_error",
				error: "Something went wrong",
			});

			expect(repo.upsertByMessageSid).toHaveBeenCalledWith(
				expect.objectContaining({
					error: "Something went wrong",
				}),
			);
		});
	});

	describe("saveWebhookLog", () => {
		it("adds source label to entry", async () => {
			const repo = buildWebhookLogRepository();

			await saveWebhookLog(repo, {
				direction: "inbound",
				status: "received",
			});

			expect(repo.save).toHaveBeenCalledWith({
				source: sourceLabel,
				direction: "inbound",
				status: "received",
			});
		});
	});

	describe("saveProcessingErrorLog", () => {
		it("saves processing error with correct params", async () => {
			const repo = buildWebhookLogRepository();
			const messageSid = asMessageSid("SM00000000000000000000000000000001");

			await saveProcessingErrorLog({
				webhookLogRepository: repo,
				messageSid,
				fromNumber: "+15551234567" as E164PhoneNumber,
				toNumber: "+15559876543" as E164PhoneNumber,
				requestUrl: "https://example.com/webhook",
				error: "Processing failed",
			});

			expect(repo.save).toHaveBeenCalledWith({
				source: sourceLabel,
				direction: "inbound",
				status: "processing_error",
				requestUrl: "https://example.com/webhook",
				messageSid,
				fromNumber: "+15551234567",
				toNumber: "+15559876543",
				error: "Processing failed",
			});
		});

		it("uses provided direction when specified", async () => {
			const repo = buildWebhookLogRepository();

			await saveProcessingErrorLog({
				webhookLogRepository: repo,
				messageSid: asMessageSid("SM00000000000000000000000000000001"),
				fromNumber: "+15551234567" as E164PhoneNumber,
				toNumber: "+15559876543" as E164PhoneNumber,
				requestUrl: "https://example.com/webhook",
				error: "Error",
				direction: "outbound",
			});

			expect(repo.save).toHaveBeenCalledWith(
				expect.objectContaining({
					direction: "outbound",
				}),
			);
		});

		it("normalizes WhatsApp numbers to E164", async () => {
			const repo = buildWebhookLogRepository();

			await saveProcessingErrorLog({
				webhookLogRepository: repo,
				messageSid: asMessageSid("SM00000000000000000000000000000001"),
				fromNumber: "whatsapp:+15551234567" as WhatsAppNumber,
				toNumber: "whatsapp:+15559876543" as WhatsAppNumber,
				requestUrl: "https://example.com/webhook",
				error: "Error",
			});

			expect(repo.save).toHaveBeenCalledWith(
				expect.objectContaining({
					fromNumber: "+15551234567",
					toNumber: "+15559876543",
				}),
			);
		});
	});

	describe("saveOutboundWebhookLog", () => {
		it("saves outbound log with correct params", async () => {
			const repo = buildWebhookLogRepository();
			const messageSid = asMessageSid("SM00000000000000000000000000000001");

			await saveOutboundWebhookLog({
				webhookLogRepository: repo,
				requestUrl: "https://example.com/webhook",
				fromNumber: "+15551234567" as E164PhoneNumber,
				toNumber: "+15559876543" as E164PhoneNumber,
				response: "Hello!",
				messageSid,
				status: "delivered",
			});

			expect(repo.save).toHaveBeenCalledWith({
				source: sourceLabel,
				direction: "outbound",
				status: "delivered",
				requestUrl: "https://example.com/webhook",
				messageSid,
				fromNumber: "+15551234567",
				toNumber: "+15559876543",
				payload: { message: "Hello!" },
			});
		});

		it("defaults status to sent when not provided", async () => {
			const repo = buildWebhookLogRepository();

			await saveOutboundWebhookLog({
				webhookLogRepository: repo,
				requestUrl: "https://example.com/webhook",
				fromNumber: "+15551234567" as E164PhoneNumber,
				toNumber: "+15559876543" as E164PhoneNumber,
				response: "Hello!",
			});

			expect(repo.save).toHaveBeenCalledWith(
				expect.objectContaining({
					status: "sent",
				}),
			);
		});
	});

	describe("saveTypingFailedLog", () => {
		it("saves typing failed log", async () => {
			const repo = buildWebhookLogRepository();
			const messageSid = asMessageSid("SM00000000000000000000000000000001");

			await saveTypingFailedLog({
				webhookLogRepository: repo,
				messageSid,
				error: "Typing indicator failed",
			});

			expect(repo.save).toHaveBeenCalledWith({
				source: sourceLabel,
				status: "typing_failed",
				messageSid,
				error: "Typing indicator failed",
			});
		});
	});

	describe("saveSendFailedLog", () => {
		it("saves send failed log with correct params", async () => {
			const repo = buildWebhookLogRepository();

			await saveSendFailedLog({
				webhookLogRepository: repo,
				from: "+15551234567" as E164PhoneNumber,
				to: "+15559876543" as E164PhoneNumber,
				response: "Hello!",
				error: "Send failed",
			});

			expect(repo.save).toHaveBeenCalledWith({
				source: sourceLabel,
				direction: "outbound",
				status: "send_failed",
				fromNumber: "+15551234567",
				toNumber: "+15559876543",
				error: "Send failed",
				payload: { message: "Hello!" },
			});
		});

		it("includes error details when provided", async () => {
			const repo = buildWebhookLogRepository();

			await saveSendFailedLog({
				webhookLogRepository: repo,
				to: "+15559876543" as E164PhoneNumber,
				response: "Hello!",
				error: "Send failed",
				errorDetails: { event: "test.error", chatId: "chat-123" },
			});

			expect(repo.save).toHaveBeenCalledWith(
				expect.objectContaining({
					payload: {
						message: "Hello!",
						errorDetails: { event: "test.error", chatId: "chat-123" },
					},
				}),
			);
		});

		it("handles undefined from number", async () => {
			const repo = buildWebhookLogRepository();

			await saveSendFailedLog({
				webhookLogRepository: repo,
				to: "+15559876543" as E164PhoneNumber,
				response: "Hello!",
				error: "Send failed",
			});

			expect(repo.save).toHaveBeenCalledWith(
				expect.objectContaining({
					fromNumber: undefined,
				}),
			);
		});
	});
});
