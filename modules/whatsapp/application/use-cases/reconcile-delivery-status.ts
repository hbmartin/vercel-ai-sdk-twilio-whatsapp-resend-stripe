import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { MessageSid } from "@/modules/kernel/domain";
import { createLogger } from "@/modules/kernel/observability";
import type {
	StuckDeliveryStatusRecord,
	WebhookLogRepository,
} from "@/modules/webhooks";
import { RECONCILIATION_LIMITS } from "@/modules/whatsapp/config";
import type { MessageStatusPort } from "../ports/message-status-port";
import type { UpdateDeliveryStatus } from "./update-delivery-status";

const logger = createLogger("reconcile-delivery-status");

export namespace ReconcileDeliveryStatus {
	export interface Params {
		staleThresholdHours?: number;
		limit?: number;
		concurrency?: number;
	}

	export interface Result {
		total: number;
		reconciled: number;
		conflicts: number;
		errors: number;
	}

	export interface Dependencies {
		webhookLogRepository: WebhookLogRepository;
		messageStatusPort: MessageStatusPort;
		updateDeliveryStatus: (
			params: UpdateDeliveryStatus.Params,
		) => Promise<UpdateDeliveryStatus.Result>;
		clock: Clock;
	}
}

type ReconcileOutcome = "reconciled" | "conflict" | "error" | "ignored";

function resolveReconciliationWindow(
	clock: Clock,
	params: ReconcileDeliveryStatus.Params,
) {
	const now = clock.now();
	const staleThresholdHours =
		params.staleThresholdHours ?? RECONCILIATION_LIMITS.staleThresholdHours;
	const limit = params.limit ?? RECONCILIATION_LIMITS.batchSize;
	const olderThan = new Date(
		now.getTime() - staleThresholdHours * 60 * 60 * 1000,
	);

	return { olderThan, limit };
}

function resolveConcurrency(
	params: ReconcileDeliveryStatus.Params,
	total: number,
): number {
	const configured = params.concurrency ?? RECONCILIATION_LIMITS.concurrency;
	const normalized = Number.isFinite(configured)
		? Math.trunc(configured)
		: RECONCILIATION_LIMITS.concurrency;
	const bounded = Math.max(1, normalized);
	return Math.min(bounded, total);
}

async function mapWithConcurrency<TItem, TResult>(params: {
	items: TItem[];
	concurrency: number;
	worker: (item: TItem) => Promise<TResult>;
}): Promise<TResult[]> {
	const { items, concurrency, worker } = params;
	if (items.length === 0) {
		return [];
	}

	const results: TResult[] = new Array(items.length);
	let nextIndex = 0;

	const runWorker = async (): Promise<void> => {
		const currentIndex = nextIndex;
		nextIndex += 1;
		if (currentIndex >= items.length) {
			return;
		}
		const item = items[currentIndex];
		if (item === undefined) {
			return;
		}
		results[currentIndex] = await worker(item);
		return runWorker();
	};

	const workerCount = Math.min(concurrency, items.length);
	await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

	return results;
}

function tallyOutcomes(outcomes: ReconcileOutcome[]): {
	reconciled: number;
	conflicts: number;
	errors: number;
} {
	let reconciled = 0;
	let conflicts = 0;
	let errors = 0;

	for (const outcome of outcomes) {
		if (outcome === "reconciled") {
			reconciled += 1;
		}
		if (outcome === "conflict") {
			conflicts += 1;
		}
		if (outcome === "error") {
			errors += 1;
		}
	}

	return { reconciled, conflicts, errors };
}

async function fetchMessageStatusSafely(
	messageStatusPort: MessageStatusPort,
	messageSid: MessageSid,
) {
	try {
		return await messageStatusPort.fetchMessageStatus(messageSid);
	} catch (err) {
		logger.error({
			event: "reconcile.fetch_message_status_failed",
			details: { messageSid },
			error: err instanceof Error ? err.message : String(err),
		});
		return;
	}
}

async function reconcileRecord(
	dependencies: ReconcileDeliveryStatus.Dependencies,
	record: StuckDeliveryStatusRecord,
): Promise<ReconcileOutcome> {
	const statusResult = await fetchMessageStatusSafely(
		dependencies.messageStatusPort,
		record.messageSid,
	);
	if (!statusResult) {
		return "error";
	}

	const deliveryStatus = statusResult.status;

	try {
		const result = await dependencies.updateDeliveryStatus({
			messageSid: record.messageSid,
			deliveryStatus,
		});

		if (result.outcome === "updated") {
			logger.info({
				event: "reconcile.record_reconciled",
				details: { messageSid: record.messageSid, deliveryStatus },
			});
			return "reconciled";
		}

		if (result.outcome === "not_updated") {
			logger.warn({
				event: "reconcile.record_conflict",
				details: {
					messageSid: record.messageSid,
					deliveryStatus,
					reason: "status_not_updated",
				},
			});
			return "conflict";
		}

		return "ignored";
	} catch (err) {
		logger.error({
			event: "reconcile.update_delivery_status_failed",
			details: { messageSid: record.messageSid, deliveryStatus },
			error: err instanceof Error ? err.message : String(err),
		});
		return "error";
	}
}

export function createReconcileDeliveryStatus(
	dependencies: ReconcileDeliveryStatus.Dependencies,
) {
	return async function reconcileDeliveryStatus(
		params: ReconcileDeliveryStatus.Params = {},
	): Promise<ReconcileDeliveryStatus.Result> {
		const { olderThan, limit } = resolveReconciliationWindow(
			dependencies.clock,
			params,
		);
		const stuckMessages =
			await dependencies.webhookLogRepository.findStuckDeliveryStatuses({
				olderThan,
				limit,
			});

		const concurrency = resolveConcurrency(params, stuckMessages.length);
		const outcomes = await mapWithConcurrency({
			items: stuckMessages,
			concurrency,
			worker: (record) => reconcileRecord(dependencies, record),
		});
		const { reconciled, conflicts, errors } = tallyOutcomes(outcomes);

		return {
			total: stuckMessages.length,
			reconciled,
			conflicts,
			errors,
		};
	};
}
