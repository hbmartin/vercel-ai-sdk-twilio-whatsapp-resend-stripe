import { describe, expect, it, vi } from "vitest";
import type { WebhookLogRepository } from "@/modules/webhooks";
import { createGetDeliveryStatusSummary } from "@/modules/whatsapp/application/use-cases/get-delivery-status-summary";

const buildWebhookLogRepository = (
	overrides: Partial<WebhookLogRepository> = {},
): WebhookLogRepository => ({
	getByMessageSid: vi.fn(),
	getDeliveryStatus: vi.fn(),
	createPending: vi.fn(),
	tryClaimForProcessing: vi.fn().mockResolvedValue({ claimed: true }),
	upsertByMessageSid: vi.fn(),
	updateDeliveryStatus: vi.fn(),
	findStuckDeliveryStatuses: vi.fn(),
	countByDeliveryStatus: vi.fn().mockResolvedValue({}),
	save: vi.fn(),
	...overrides,
});

describe("get-delivery-status-summary use case", () => {
	it("returns counts with failure aggregation", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			countByDeliveryStatus: vi.fn().mockResolvedValue({
				sent: 5,
				delivered: 3,
				failed: 1,
				undelivered: 2,
				canceled: 1,
				read: 4,
			}),
		});

		const getSummary = createGetDeliveryStatusSummary({
			webhookLogRepository,
			clock: { now: () => new Date("2024-03-02T00:00:00Z") },
		});

		const result = await getSummary();

		expect(result).toEqual({
			sent: 5,
			delivered: 3,
			failed: 4,
			read: 4,
		});
	});

	it("returns zeros when no delivery statuses exist", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			countByDeliveryStatus: vi.fn().mockResolvedValue({}),
		});

		const getSummary = createGetDeliveryStatusSummary({
			webhookLogRepository,
			clock: { now: () => new Date("2024-03-02T00:00:00Z") },
		});

		const result = await getSummary();

		expect(result).toEqual({
			sent: 0,
			delivered: 0,
			failed: 0,
			read: 0,
		});
	});

	it("handles partial counts where only some statuses exist", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			countByDeliveryStatus: vi.fn().mockResolvedValue({
				sent: 10,
				delivered: 7,
			}),
		});

		const getSummary = createGetDeliveryStatusSummary({
			webhookLogRepository,
			clock: { now: () => new Date("2024-03-02T00:00:00Z") },
		});

		const result = await getSummary();

		expect(result).toEqual({
			sent: 10,
			delivered: 7,
			failed: 0,
			read: 0,
		});
	});

	it("passes 24-hour lookback window to repository", async () => {
		const countByDeliveryStatus = vi.fn().mockResolvedValue({});
		const webhookLogRepository = buildWebhookLogRepository({
			countByDeliveryStatus,
		});

		const now = new Date("2024-03-02T12:00:00Z");
		const getSummary = createGetDeliveryStatusSummary({
			webhookLogRepository,
			clock: { now: () => now },
		});

		await getSummary();

		const expectedSince = new Date("2024-03-01T12:00:00Z");
		expect(countByDeliveryStatus).toHaveBeenCalledWith({
			since: expectedSince,
		});
	});

	it("aggregates only failed+undelivered when canceled is absent", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			countByDeliveryStatus: vi.fn().mockResolvedValue({
				failed: 3,
				undelivered: 2,
			}),
		});

		const getSummary = createGetDeliveryStatusSummary({
			webhookLogRepository,
			clock: { now: () => new Date("2024-03-02T00:00:00Z") },
		});

		const result = await getSummary();

		expect(result.failed).toBe(5);
	});
});
