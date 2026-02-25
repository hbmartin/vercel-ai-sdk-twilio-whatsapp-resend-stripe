import { beforeEach, describe, expect, it, vi } from "vitest";
import { asMessageSid } from "@/modules/kernel/domain/ids";
import type { WebhookLogRepository } from "@/modules/webhooks";
import type { MessageStatusPort } from "@/modules/whatsapp/application/ports/message-status-port";

const mockLogger = vi.hoisted(() => ({
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
}));

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: () => mockLogger,
}));

import { createReconcileDeliveryStatus } from "@/modules/whatsapp/application/use-cases/reconcile-delivery-status";

const buildWebhookLogRepository = (
	overrides: Partial<WebhookLogRepository> = {},
): WebhookLogRepository => ({
	getByMessageSid: vi.fn(),
	getDeliveryStatus: vi.fn(),
	createPending: vi.fn(),
	tryClaimForProcessing: vi.fn().mockResolvedValue({ claimed: true }),
	upsertByMessageSid: vi.fn(),
	updateDeliveryStatus: vi.fn(),
	findStuckDeliveryStatuses: vi.fn().mockResolvedValue([]),
	countByDeliveryStatus: vi.fn(),
	save: vi.fn(),
	...overrides,
});

const buildMessageStatusPort = (
	overrides: Partial<MessageStatusPort> = {},
): MessageStatusPort => ({
	fetchMessageStatus: vi.fn(),
	...overrides,
});

interface Deferred<T> {
	promise: Promise<T>;
	resolve: (value: T) => void;
}

function createDeferred<T>(): Deferred<T> {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((resolver) => {
		resolve = resolver;
	});
	return { promise, resolve };
}

describe("reconcile-delivery-status use case", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("reconciles stuck messages and counts updates", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi.fn().mockResolvedValue([
				{
					messageSid: asMessageSid("SM00000000000000000000000000000123"),
					deliveryStatus: "sent",
				},
				{
					messageSid: asMessageSid("SM00000000000000000000000000000124"),
					deliveryStatus: "queued",
				},
			]),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi
				.fn()
				.mockResolvedValueOnce({
					messageSid: asMessageSid("SM00000000000000000000000000000123"),
					status: "delivered",
				})
				.mockResolvedValueOnce({
					messageSid: asMessageSid("SM00000000000000000000000000000124"),
					status: "read",
				}),
		});

		const updateDeliveryStatus = vi
			.fn()
			.mockResolvedValue({ outcome: "updated", previousStatus: null });

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		const result = await reconcileDeliveryStatus();

		expect(result).toEqual({
			total: 2,
			reconciled: 2,
			conflicts: 0,
			errors: 0,
		});
	});

	it("counts errors for fetch failures", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi.fn().mockResolvedValue([
				{
					messageSid: asMessageSid("SM00000000000000000000000000000123"),
					deliveryStatus: "sent",
				},
				{
					messageSid: asMessageSid("SM00000000000000000000000000000124"),
					deliveryStatus: "queued",
				},
			]),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi
				.fn()
				.mockRejectedValueOnce(new Error("Twilio error"))
				.mockRejectedValueOnce(
					new Error('Unrecognized Twilio status "scheduled"'),
				),
		});

		const updateDeliveryStatus = vi.fn();

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		const result = await reconcileDeliveryStatus();

		expect(result).toEqual({
			total: 2,
			reconciled: 0,
			conflicts: 0,
			errors: 2,
		});
		expect(updateDeliveryStatus).not.toHaveBeenCalled();
	});

	it("logs fetch failures with messageSid", async () => {
		const sid = asMessageSid("SM00000000000000000000000000000123");
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi
				.fn()
				.mockResolvedValue([{ messageSid: sid, deliveryStatus: "sent" }]),
		});

		const fetchError = new Error("Twilio timeout");
		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi.fn().mockRejectedValue(fetchError),
		});

		const updateDeliveryStatus = vi.fn();

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		await reconcileDeliveryStatus();

		expect(mockLogger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "reconcile.fetch_message_status_failed",
				details: { messageSid: sid },
				error: "Twilio timeout",
			}),
		);
	});

	it("counts not_updated outcomes as conflicts, not errors", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi.fn().mockResolvedValue([
				{
					messageSid: asMessageSid("SM00000000000000000000000000000123"),
					deliveryStatus: "sent",
				},
			]),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi.fn().mockResolvedValue({
				messageSid: asMessageSid("SM00000000000000000000000000000123"),
				status: "delivered",
			}),
		});

		const updateDeliveryStatus = vi.fn().mockResolvedValue({
			outcome: "not_updated",
			reason: "conflict_or_missing",
		});

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		const result = await reconcileDeliveryStatus();

		expect(result).toEqual({
			total: 1,
			reconciled: 0,
			conflicts: 1,
			errors: 0,
		});
	});

	it("returns zeros when no stuck messages exist", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi.fn().mockResolvedValue([]),
		});

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort: buildMessageStatusPort(),
			updateDeliveryStatus: vi.fn(),
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		const result = await reconcileDeliveryStatus();

		expect(result).toEqual({
			total: 0,
			reconciled: 0,
			conflicts: 0,
			errors: 0,
		});
	});

	it("handles mixed outcomes in a single batch", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi.fn().mockResolvedValue([
				{
					messageSid: asMessageSid("SM00000000000000000000000000000001"),
					deliveryStatus: "sent",
				},
				{
					messageSid: asMessageSid("SM00000000000000000000000000000002"),
					deliveryStatus: "queued",
				},
				{
					messageSid: asMessageSid("SM00000000000000000000000000000003"),
					deliveryStatus: "sending",
				},
			]),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi
				.fn()
				.mockResolvedValueOnce({
					messageSid: asMessageSid("SM00000000000000000000000000000001"),
					status: "delivered",
				})
				.mockRejectedValueOnce(new Error("Twilio error"))
				.mockResolvedValueOnce({
					messageSid: asMessageSid("SM00000000000000000000000000000003"),
					status: "read",
				}),
		});

		const updateDeliveryStatus = vi
			.fn()
			.mockResolvedValueOnce({ outcome: "updated", previousStatus: null })
			.mockResolvedValueOnce({
				outcome: "not_updated",
				reason: "conflict_or_missing",
			});

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		const result = await reconcileDeliveryStatus();

		expect(result).toEqual({
			total: 3,
			reconciled: 1,
			conflicts: 1,
			errors: 1,
		});
	});

	it("uses custom staleThresholdHours and limit params", async () => {
		const findStuckDeliveryStatuses = vi.fn().mockResolvedValue([]);
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses,
		});

		const now = new Date("2024-03-01T12:00:00Z");
		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort: buildMessageStatusPort(),
			updateDeliveryStatus: vi.fn(),
			clock: { now: () => now },
		});

		await reconcileDeliveryStatus({ staleThresholdHours: 6, limit: 25 });

		const expectedOlderThan = new Date("2024-03-01T06:00:00Z");
		expect(findStuckDeliveryStatuses).toHaveBeenCalledWith({
			olderThan: expectedOlderThan,
			limit: 25,
		});
	});

	it("logs non-Error fetch failures", async () => {
		const sid = asMessageSid("SM00000000000000000000000000000001");
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi
				.fn()
				.mockResolvedValue([{ messageSid: sid, deliveryStatus: "sent" }]),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi.fn().mockRejectedValue("string error"),
		});

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus: vi.fn(),
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		await reconcileDeliveryStatus();

		expect(mockLogger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				error: "string error",
			}),
		);
	});

	it("counts errors when updateDeliveryStatus throws", async () => {
		const sid = asMessageSid("SM00000000000000000000000000000001");
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi
				.fn()
				.mockResolvedValue([{ messageSid: sid, deliveryStatus: "sent" }]),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi.fn().mockResolvedValue({
				messageSid: sid,
				status: "delivered",
			}),
		});

		const updateDeliveryStatus = vi
			.fn()
			.mockRejectedValue(new Error("DB error"));

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		const result = await reconcileDeliveryStatus();

		expect(result).toEqual({
			total: 1,
			reconciled: 0,
			conflicts: 0,
			errors: 1,
		});
		expect(mockLogger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "reconcile.update_delivery_status_failed",
				details: { messageSid: sid, deliveryStatus: "delivered" },
				error: "DB error",
			}),
		);
	});

	it("logs non-Error updateDeliveryStatus failures", async () => {
		const sid = asMessageSid("SM00000000000000000000000000000001");
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi
				.fn()
				.mockResolvedValue([{ messageSid: sid, deliveryStatus: "sent" }]),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi.fn().mockResolvedValue({
				messageSid: sid,
				status: "delivered",
			}),
		});

		const updateDeliveryStatus = vi.fn().mockRejectedValue("string error");

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		await reconcileDeliveryStatus();

		expect(mockLogger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				error: "string error",
			}),
		);
	});

	it("ignores unknown outcomes from updateDeliveryStatus", async () => {
		const sid = asMessageSid("SM00000000000000000000000000000001");
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi
				.fn()
				.mockResolvedValue([{ messageSid: sid, deliveryStatus: "sent" }]),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi.fn().mockResolvedValue({
				messageSid: sid,
				status: "delivered",
			}),
		});

		const updateDeliveryStatus = vi.fn().mockResolvedValue({
			outcome: "skipped",
		});

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		const result = await reconcileDeliveryStatus();

		expect(result).toEqual({
			total: 1,
			reconciled: 0,
			conflicts: 0,
			errors: 0,
		});
	});

	it("logs reconciled records with messageSid and deliveryStatus", async () => {
		const sid = asMessageSid("SM00000000000000000000000000000001");
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi
				.fn()
				.mockResolvedValue([{ messageSid: sid, deliveryStatus: "sent" }]),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi.fn().mockResolvedValue({
				messageSid: sid,
				status: "delivered",
			}),
		});

		const updateDeliveryStatus = vi.fn().mockResolvedValue({
			outcome: "updated",
			previousStatus: "sent",
		});

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		await reconcileDeliveryStatus();

		expect(mockLogger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "reconcile.record_reconciled",
				details: { messageSid: sid, deliveryStatus: "delivered" },
			}),
		);
	});

	it("logs conflict records with messageSid and deliveryStatus", async () => {
		const sid = asMessageSid("SM00000000000000000000000000000001");
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi
				.fn()
				.mockResolvedValue([{ messageSid: sid, deliveryStatus: "sent" }]),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi.fn().mockResolvedValue({
				messageSid: sid,
				status: "delivered",
			}),
		});

		const updateDeliveryStatus = vi.fn().mockResolvedValue({
			outcome: "not_updated",
			reason: "conflict_or_missing",
		});

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		await reconcileDeliveryStatus();

		expect(mockLogger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "reconcile.record_conflict",
				details: {
					messageSid: sid,
					deliveryStatus: "delivered",
					reason: "status_not_updated",
				},
			}),
		);
	});

	it("limits concurrent reconciliation work when concurrency is set", async () => {
		const records = [
			{
				messageSid: asMessageSid("SM00000000000000000000000000000010"),
				deliveryStatus: "sent",
			},
			{
				messageSid: asMessageSid("SM00000000000000000000000000000011"),
				deliveryStatus: "sent",
			},
			{
				messageSid: asMessageSid("SM00000000000000000000000000000012"),
				deliveryStatus: "sent",
			},
			{
				messageSid: asMessageSid("SM00000000000000000000000000000013"),
				deliveryStatus: "sent",
			},
		];

		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi.fn().mockResolvedValue(records),
		});

		const deferreds = records.map(() =>
			createDeferred<{
				messageSid: ReturnType<typeof asMessageSid>;
				status: "delivered";
			}>(),
		);
		const messageSids = records.map((record) => record.messageSid);
		const fallbackMessageSid =
			messageSids[0] ?? asMessageSid("SM00000000000000000000000000000000");

		let inFlight = 0;
		let maxInFlight = 0;
		let callIndex = 0;

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi.fn().mockImplementation(() => {
				const currentIndex = callIndex;
				callIndex += 1;
				inFlight += 1;
				maxInFlight = Math.max(maxInFlight, inFlight);
				const deferred = deferreds[currentIndex];
				if (!deferred) {
					return Promise.resolve({
						messageSid: fallbackMessageSid,
						status: "delivered",
					});
				}
				return deferred.promise.then((value) => {
					inFlight -= 1;
					return value;
				});
			}),
		});

		const updateDeliveryStatus = vi
			.fn()
			.mockResolvedValue({ outcome: "updated", previousStatus: null });

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		const runPromise = reconcileDeliveryStatus({ concurrency: 2 });

		for (const [index, deferred] of deferreds.entries()) {
			deferred.resolve({
				messageSid: messageSids[index] ?? fallbackMessageSid,
				status: "delivered",
			});
		}

		await runPromise;

		expect(maxInFlight).toBe(2);
	});

	it("uses default concurrency when not specified", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi.fn().mockResolvedValue([
				{
					messageSid: asMessageSid("SM00000000000000000000000000000001"),
					deliveryStatus: "sent",
				},
			]),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi.fn().mockResolvedValue({
				messageSid: asMessageSid("SM00000000000000000000000000000001"),
				status: "delivered",
			}),
		});

		const updateDeliveryStatus = vi.fn().mockResolvedValue({
			outcome: "updated",
			previousStatus: null,
		});

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		const result = await reconcileDeliveryStatus({});

		expect(result.total).toBe(1);
		expect(result.reconciled).toBe(1);
	});

	it("handles non-finite concurrency by using default", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi.fn().mockResolvedValue([
				{
					messageSid: asMessageSid("SM00000000000000000000000000000001"),
					deliveryStatus: "sent",
				},
			]),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi.fn().mockResolvedValue({
				messageSid: asMessageSid("SM00000000000000000000000000000001"),
				status: "delivered",
			}),
		});

		const updateDeliveryStatus = vi.fn().mockResolvedValue({
			outcome: "updated",
			previousStatus: null,
		});

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		const result = await reconcileDeliveryStatus({ concurrency: Number.NaN });

		expect(result.total).toBe(1);
		expect(result.reconciled).toBe(1);
	});

	it("handles zero concurrency by using minimum of 1", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi.fn().mockResolvedValue([
				{
					messageSid: asMessageSid("SM00000000000000000000000000000001"),
					deliveryStatus: "sent",
				},
			]),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi.fn().mockResolvedValue({
				messageSid: asMessageSid("SM00000000000000000000000000000001"),
				status: "delivered",
			}),
		});

		const updateDeliveryStatus = vi.fn().mockResolvedValue({
			outcome: "updated",
			previousStatus: null,
		});

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		const result = await reconcileDeliveryStatus({ concurrency: 0 });

		expect(result.total).toBe(1);
		expect(result.reconciled).toBe(1);
	});

	it("handles negative concurrency by using minimum of 1", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi.fn().mockResolvedValue([
				{
					messageSid: asMessageSid("SM00000000000000000000000000000001"),
					deliveryStatus: "sent",
				},
			]),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi.fn().mockResolvedValue({
				messageSid: asMessageSid("SM00000000000000000000000000000001"),
				status: "delivered",
			}),
		});

		const updateDeliveryStatus = vi.fn().mockResolvedValue({
			outcome: "updated",
			previousStatus: null,
		});

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		const result = await reconcileDeliveryStatus({ concurrency: -5 });

		expect(result.total).toBe(1);
		expect(result.reconciled).toBe(1);
	});

	it("truncates decimal concurrency to integer", async () => {
		const records = [
			{
				messageSid: asMessageSid("SM00000000000000000000000000000001"),
				deliveryStatus: "sent",
			},
			{
				messageSid: asMessageSid("SM00000000000000000000000000000002"),
				deliveryStatus: "sent",
			},
		];

		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi.fn().mockResolvedValue(records),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi.fn().mockResolvedValue({
				messageSid: asMessageSid("SM00000000000000000000000000000001"),
				status: "delivered",
			}),
		});

		const updateDeliveryStatus = vi.fn().mockResolvedValue({
			outcome: "updated",
			previousStatus: null,
		});

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		const result = await reconcileDeliveryStatus({ concurrency: 1.9 });

		expect(result.total).toBe(2);
	});

	it("caps concurrency to total items when concurrency exceeds item count", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			findStuckDeliveryStatuses: vi.fn().mockResolvedValue([
				{
					messageSid: asMessageSid("SM00000000000000000000000000000001"),
					deliveryStatus: "sent",
				},
			]),
		});

		const messageStatusPort = buildMessageStatusPort({
			fetchMessageStatus: vi.fn().mockResolvedValue({
				messageSid: asMessageSid("SM00000000000000000000000000000001"),
				status: "delivered",
			}),
		});

		const updateDeliveryStatus = vi.fn().mockResolvedValue({
			outcome: "updated",
			previousStatus: null,
		});

		const reconcileDeliveryStatus = createReconcileDeliveryStatus({
			webhookLogRepository,
			messageStatusPort,
			updateDeliveryStatus,
			clock: { now: () => new Date("2024-03-01T12:00:00Z") },
		});

		const result = await reconcileDeliveryStatus({ concurrency: 100 });

		expect(result.total).toBe(1);
		expect(result.reconciled).toBe(1);
	});
});
