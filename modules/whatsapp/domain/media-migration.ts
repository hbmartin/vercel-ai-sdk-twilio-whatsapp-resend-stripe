import type { Attachment } from "@/modules/chats";
import type { MessageId } from "@/modules/kernel/domain";
import type { InboundMessage } from "./inbound-message";

const BLOB_STORAGE_HOST = "blob.vercel-storage.com";

export interface MigrateMediaUrlsParams {
	messageId: MessageId;
	inboundMessage: InboundMessage;
}

export function isAlreadyMigrated(url: string): boolean {
	try {
		const parsed = new URL(url);
		const hostname = parsed.hostname.toLowerCase();
		return (
			hostname === BLOB_STORAGE_HOST ||
			hostname.endsWith(`.${BLOB_STORAGE_HOST}`)
		);
	} catch {
		return false;
	}
}

export function needsMigration(attachments: Attachment[]): boolean {
	return attachments.some((a) => !isAlreadyMigrated(a.url));
}
