import type { UserId } from "@/modules/kernel/domain";

export interface Suggestion {
	id: string;
	documentId: string;
	originalText: string;
	suggestedText: string;
	description: string | null;
	isResolved: boolean;
	userId: UserId;
	createdAt: Date;
}
