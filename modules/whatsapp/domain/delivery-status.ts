export type {
	DeliveryStatus,
	ProgressDeliveryStatus,
	TerminalFailureStatus,
} from "@/modules/kernel/domain";
export {
	DELIVERY_STATUS_ORDER,
	DeliveryStatusSchema,
	parseDeliveryStatus,
	TERMINAL_FAILURE_STATUSES,
} from "@/modules/kernel/domain";

import {
	DELIVERY_STATUS_ORDER,
	type DeliveryStatus,
	TERMINAL_FAILURE_STATUSES,
} from "@/modules/kernel/domain";

const PROGRESS_STATUS_RANK: ReadonlyMap<DeliveryStatus, number> = new Map(
	DELIVERY_STATUS_ORDER.map((status, index) => [status, index]),
);

const TERMINAL_FAILURE_STATUS_SET = new Set<string>(TERMINAL_FAILURE_STATUSES);

const TERMINAL_SUCCESS_RANK = PROGRESS_STATUS_RANK.get("delivered") ?? 4;

function isTerminalFailure(status: DeliveryStatus): boolean {
	return TERMINAL_FAILURE_STATUS_SET.has(status);
}

export function shouldTransition(
	current: DeliveryStatus | undefined,
	incoming: DeliveryStatus,
): boolean {
	if (!current) {
		return true;
	}

	if (isTerminalFailure(current)) {
		return false;
	}

	const currentRank = PROGRESS_STATUS_RANK.get(current);

	if (isTerminalFailure(incoming)) {
		return currentRank !== undefined && currentRank < TERMINAL_SUCCESS_RANK;
	}

	const incomingRank = PROGRESS_STATUS_RANK.get(incoming);

	if (currentRank === undefined || incomingRank === undefined) {
		return false;
	}

	return incomingRank >= currentRank;
}
