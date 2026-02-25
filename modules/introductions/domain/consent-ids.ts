import { ensureNonEmptyId } from "@/modules/kernel/domain";

declare const ConsentWorkflowIdBrand: unique symbol;
declare const ConsentAttemptIdBrand: unique symbol;
declare const FollowUpTaskIdBrand: unique symbol;

export type ConsentWorkflowId = string & {
	readonly [ConsentWorkflowIdBrand]: typeof ConsentWorkflowIdBrand;
};

export type ConsentAttemptId = string & {
	readonly [ConsentAttemptIdBrand]: typeof ConsentAttemptIdBrand;
};

export type FollowUpTaskId = string & {
	readonly [FollowUpTaskIdBrand]: typeof FollowUpTaskIdBrand;
};

export function asConsentWorkflowId(id: string): ConsentWorkflowId {
	ensureNonEmptyId(id, "ConsentWorkflowId");
	return id as ConsentWorkflowId;
}

export function asConsentAttemptId(id: string): ConsentAttemptId {
	ensureNonEmptyId(id, "ConsentAttemptId");
	return id as ConsentAttemptId;
}

export function asFollowUpTaskId(id: string): FollowUpTaskId {
	ensureNonEmptyId(id, "FollowUpTaskId");
	return id as FollowUpTaskId;
}
