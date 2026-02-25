import { describe, expect, it, vi } from "vitest";
import { asMessageSid } from "@/modules/kernel/domain";
import { asWebhookLogId, type WebhookLogRepository } from "@/modules/webhooks";
import {
	sourceLabel,
	toE164PhoneNumber,
	toWhatsAppNumber,
	type WhatsAppLogger,
	type WhatsAppMessenger,
} from "@/modules/whatsapp";
import { UNREGISTERED_USER_RESPONSE } from "@/modules/whatsapp/application/use-cases/whatsapp-webhook/constants";
import { notifyUnregisteredUser } from "@/modules/whatsapp/application/use-cases/whatsapp-webhook/notify-unregistered-user";

const buildMessenger = (
	overrides: Partial<WhatsAppMessenger> = {},
): WhatsAppMessenger => ({
	sendTypingIndicator: vi.fn().mockResolvedValue(undefined),
	sendMessageWithRetry: vi.fn().mockResolvedValue({
		sid: asMessageSid("SM00000000000000000000000000000001"),
		status: "sent",
	}),
	getErrorMetadata: vi.fn().mockReturnValue(undefined),
	...overrides,
});

const buildLogger = (): WhatsAppLogger => ({
	log: vi.fn(),
});

const buildWebhookLogRepository = (
	overrides: Partial<WebhookLogRepository> = {},
): WebhookLogRepository => ({
	getByMessageSid: vi.fn().mockResolvedValue(null),
	getDeliveryStatus: vi.fn().mockResolvedValue(null),
	createPending: vi
		.fn()
		.mockResolvedValue({ outcome: "created", id: asWebhookLogId("log-1") }),
	tryClaimForProcessing: vi.fn().mockResolvedValue({ claimed: true }),
	upsertByMessageSid: vi.fn().mockResolvedValue(null),
	updateDeliveryStatus: vi.fn().mockResolvedValue({ previousStatus: null }),
	findStuckDeliveryStatuses: vi.fn().mockResolvedValue([]),
	countByDeliveryStatus: vi.fn().mockResolvedValue({}),
	save: vi.fn().mockResolvedValue(undefined),
	...overrides,
});

describe("notifyUnregisteredUser", () => {
	const defaultParams = {
		to: toWhatsAppNumber("+15555550123"),
		from: toWhatsAppNumber("+15555550456"),
		requestUrl: "https://example.com/webhook",
		correlation: {
			messageSid: asMessageSid("SM00000000000000000000000000000123"),
		},
	};

	it("saves outbound webhook log on successful send", async () => {
		const messageSid = asMessageSid("SM00000000000000000000000000000001");
		const messenger = buildMessenger({
			sendMessageWithRetry: vi.fn().mockResolvedValue({
				sid: messageSid,
				status: "sent",
			}),
		});
		const webhookLogRepository = buildWebhookLogRepository();
		const logger = buildLogger();

		await notifyUnregisteredUser({
			messenger,
			webhookLogRepository,
			logger,
			...defaultParams,
		});

		expect(webhookLogRepository.save).toHaveBeenCalledWith({
			source: sourceLabel,
			direction: "outbound",
			status: "sent",
			requestUrl: undefined,
			messageSid,
			fromNumber: toE164PhoneNumber("+15555550456"),
			toNumber: toE164PhoneNumber("+15555550123"),
			payload: { message: UNREGISTERED_USER_RESPONSE },
		});
	});

	it("logs info event on successful send", async () => {
		const messenger = buildMessenger();
		const webhookLogRepository = buildWebhookLogRepository();
		const logger = buildLogger();

		await notifyUnregisteredUser({
			messenger,
			webhookLogRepository,
			logger,
			...defaultParams,
		});

		expect(logger.log).toHaveBeenCalledWith(
			"info",
			expect.objectContaining({
				event: "whatsapp.processing.unregistered_user_notified",
				direction: "outbound",
				messageSid: defaultParams.correlation.messageSid,
				toNumber: defaultParams.to,
			}),
		);
	});

	it("saves send_failed webhook log when send fails", async () => {
		const sendError = new Error("Network timeout");
		const messenger = buildMessenger({
			sendMessageWithRetry: vi.fn().mockRejectedValue(sendError),
		});
		const webhookLogRepository = buildWebhookLogRepository();
		const logger = buildLogger();

		await notifyUnregisteredUser({
			messenger,
			webhookLogRepository,
			logger,
			...defaultParams,
		});

		expect(webhookLogRepository.save).toHaveBeenCalledWith({
			source: sourceLabel,
			direction: "outbound",
			status: "send_failed",
			fromNumber: toE164PhoneNumber("+15555550456"),
			toNumber: toE164PhoneNumber("+15555550123"),
			error: "Network timeout",
			payload: {
				message: UNREGISTERED_USER_RESPONSE,
				errorDetails: {
					event: "whatsapp.processing.unregistered_user_notify_failed",
					messageSid: defaultParams.correlation.messageSid,
				},
			},
		});
	});

	it("logs error event when send fails", async () => {
		const sendError = new Error("Network timeout");
		const messenger = buildMessenger({
			sendMessageWithRetry: vi.fn().mockRejectedValue(sendError),
		});
		const webhookLogRepository = buildWebhookLogRepository();
		const logger = buildLogger();

		await notifyUnregisteredUser({
			messenger,
			webhookLogRepository,
			logger,
			...defaultParams,
		});

		expect(logger.log).toHaveBeenCalledWith(
			"error",
			expect.objectContaining({
				event: "whatsapp.processing.unregistered_user_notify_failed",
				direction: "outbound",
				error: "Network timeout",
			}),
		);
	});

	it("handles non-Error throw values", async () => {
		const messenger = buildMessenger({
			sendMessageWithRetry: vi.fn().mockRejectedValue("string error"),
		});
		const webhookLogRepository = buildWebhookLogRepository();
		const logger = buildLogger();

		await notifyUnregisteredUser({
			messenger,
			webhookLogRepository,
			logger,
			...defaultParams,
		});

		expect(webhookLogRepository.save).toHaveBeenCalledWith(
			expect.objectContaining({
				error: "string error",
			}),
		);
	});

	it("includes correlation ids in error log payload", async () => {
		const correlation = {
			messageSid: asMessageSid("SM00000000000000000000000000000789"),
			chatId: "chat-123",
		};
		const messenger = buildMessenger({
			sendMessageWithRetry: vi.fn().mockRejectedValue(new Error("fail")),
		});
		const webhookLogRepository = buildWebhookLogRepository();
		const logger = buildLogger();

		await notifyUnregisteredUser({
			messenger,
			webhookLogRepository,
			logger,
			...defaultParams,
			correlation,
		});

		expect(webhookLogRepository.save).toHaveBeenCalledWith(
			expect.objectContaining({
				payload: expect.objectContaining({
					errorDetails: expect.objectContaining({
						messageSid: correlation.messageSid,
						chatId: correlation.chatId,
					}),
				}),
			}),
		);
	});

	it("logs error but does not throw when outbound log save fails after successful send", async () => {
		const messenger = buildMessenger();
		const webhookLogRepository = buildWebhookLogRepository({
			save: vi.fn().mockRejectedValue(new Error("DB connection failed")),
		});
		const logger = buildLogger();

		await expect(
			notifyUnregisteredUser({
				messenger,
				webhookLogRepository,
				logger,
				...defaultParams,
			}),
		).resolves.toBeUndefined();

		expect(logger.log).toHaveBeenCalledWith(
			"error",
			expect.objectContaining({
				event: "whatsapp.processing.outbound_log_persist_failed",
				direction: "outbound",
				error: "DB connection failed",
			}),
		);
	});

	it("logs warning but does not throw when send failed log save fails", async () => {
		const messenger = buildMessenger({
			sendMessageWithRetry: vi.fn().mockRejectedValue(new Error("send failed")),
		});
		const webhookLogRepository = buildWebhookLogRepository({
			save: vi.fn().mockRejectedValue(new Error("DB write error")),
		});
		const logger = buildLogger();

		await expect(
			notifyUnregisteredUser({
				messenger,
				webhookLogRepository,
				logger,
				...defaultParams,
			}),
		).resolves.toBeUndefined();

		expect(logger.log).toHaveBeenCalledWith(
			"warn",
			expect.objectContaining({
				event: "whatsapp.processing.send_failed_log_persist_failed",
				direction: "outbound",
				fromNumber: defaultParams.from,
				toNumber: defaultParams.to,
				error: "DB write error",
			}),
		);
	});
});
