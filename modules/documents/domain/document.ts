import type { UserId } from "@/modules/kernel/domain";

export type DocumentKind = "text" | "sheet";

export interface Document {
	id: string;
	createdAt: Date;
	title: string;
	content: string | null;
	kind: DocumentKind;
	userId: UserId;
}
