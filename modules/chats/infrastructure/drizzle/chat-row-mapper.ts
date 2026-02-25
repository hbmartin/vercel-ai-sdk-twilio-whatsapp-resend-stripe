import type { chat as chatTable } from "@/modules/kernel/infrastructure/db/schema";
import { type Chat, createChatFromRecord } from "../../domain";

export function mapChatRow(row: typeof chatTable.$inferSelect): Chat {
	return createChatFromRecord({
		id: row.id,
		createdAt: row.createdAt,
		title: row.title,
		userId: row.userId,
		messageSid: row.messageSid ?? null,
	});
}
