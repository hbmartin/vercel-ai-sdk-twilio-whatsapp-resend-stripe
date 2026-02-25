import { describe, expect, it, vi } from "vitest";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { asMessageSid } from "@/modules/kernel/domain/ids";
import type { WebhookLogRepository } from "@/modules/webhooks";
import { createUpdateDeliveryStatus } from "@/modules/whatsapp/application/use-cases/update-delivery-status";

const buildWebhookLogRepository = (
	overrides: Partial<WebhookLogRepository> = {},
): WebhookLogRepository => ({
	getByMessageSid: vi.fn(),
	getDeliveryStatus: vi.fn().mockResolvedValue(null),
	createPending: vi.fn(),
	tryClaimForProcessing: vi.fn().mockResolvedValue({ claimed: true }),
	upsertByMessageSid: vi.fn(),
	updateDeliveryStatus: vi.fn().mockResolvedValue({ previousStatus: null }),
	findStuckDeliveryStatuses: vi.fn().mockResolvedValue([]),
	countByDeliveryStatus: vi.fn().mockResolvedValue({}),
	save: vi.fn(),
	...overrides,
});

describe("update-delivery-status use case", () => {
	it("updates when no current status", async () => {
		const now = new Date("2024-03-01T10:00:00Z");
		const clock: Clock = { now: () => now };
		const repo = buildWebhookLogRepository({
			getDeliveryStatus: vi.fn().mockResolvedValue(null),
		});

		const updateDeliveryStatus = createUpdateDeliveryStatus({
			webhookLogRepository: repo,
			clock,
		});

		const result = await updateDeliveryStatus({
			messageSid: asMessageSid("SM00000000000000000000000000000123"),
			deliveryStatus: "sent",
		});

		expect(result.outcome).toBe("updated");
		expect(repo.updateDeliveryStatus).toHaveBeenCalledWith({
			messageSid: asMessageSid("SM00000000000000000000000000000123"),
			deliveryStatus: "sent",
			deliveryStatusUpdatedAt: now,
			expectedStatus: null,
		});
	});

	it("skips when transition is not allowed", async () => {
		const repo = buildWebhookLogRepository({
			getDeliveryStatus: vi.fn().mockResolvedValue("sent"),
		});

		const updateDeliveryStatus = createUpdateDeliveryStatus({
			webhookLogRepository: repo,
			clock: { now: () => new Date() },
		});

		const result = await updateDeliveryStatus({
			messageSid: asMessageSid("SM00000000000000000000000000000123"),
			deliveryStatus: "queued",
		});

		expect(result.outcome).toBe("skipped");
		expect(repo.updateDeliveryStatus).not.toHaveBeenCalled();
	});

	it("returns not_updated when repository update fails", async () => {
		const repo = buildWebhookLogRepository({
			getDeliveryStatus: vi.fn().mockResolvedValue("queued"),
			updateDeliveryStatus: vi.fn().mockResolvedValue(null),
		});

		const updateDeliveryStatus = createUpdateDeliveryStatus({
			webhookLogRepository: repo,
			clock: { now: () => new Date() },
		});

		const result = await updateDeliveryStatus({
			messageSid: asMessageSid("SM00000000000000000000000000000123"),
			deliveryStatus: "sent",
		});

		expect(result.outcome).toBe("not_updated");
	});

	it("allows update when adapter returns null for unparseable DB value", async () => {
		const now = new Date("2024-03-01T10:00:00Z");
		const repo = buildWebhookLogRepository({
			getDeliveryStatus: vi.fn().mockResolvedValue(null),
		});

		const updateDeliveryStatus = createUpdateDeliveryStatus({
			webhookLogRepository: repo,
			clock: { now: () => now },
		});

		const result = await updateDeliveryStatus({
			messageSid: asMessageSid("SM00000000000000000000000000000123"),
			deliveryStatus: "delivered",
		});

		expect(result.outcome).toBe("updated");
		expect(repo.updateDeliveryStatus).toHaveBeenCalledWith({
			messageSid: asMessageSid("SM00000000000000000000000000000123"),
			deliveryStatus: "delivered",
			deliveryStatusUpdatedAt: now,
			expectedStatus: null,
		});
	});
});
