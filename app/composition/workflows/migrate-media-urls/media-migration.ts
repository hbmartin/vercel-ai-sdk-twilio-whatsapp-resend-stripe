import "server-only";

import { start } from "workflow/api";
import {
	hasAudioAttachment,
	type MigrateMediaUrlsParams,
} from "@/modules/whatsapp/domain";
import {
	generateAiResponseForTranscriptStep,
	transcribeAudioAttachmentsStep,
} from "./media-migration-steps";

export type { MigrateMediaUrlsParams } from "@/modules/whatsapp/domain";

async function migrateMediaUrlsWorkflow(
	params: MigrateMediaUrlsParams,
): Promise<void> {
	"use workflow";

	const { messageId, inboundMessage } = params;
	const attachments = inboundMessage.attachments;

	if (hasAudioAttachment(attachments)) {
		const transcriptResult = await transcribeAudioAttachmentsStep({
			messageId,
			attachments,
		});
		await generateAiResponseForTranscriptStep({
			inboundMessage,
			transcriptResult,
		});
	}
}

export function createMediaMigrationTrigger() {
	return async (params: MigrateMediaUrlsParams): Promise<void> => {
		await start(migrateMediaUrlsWorkflow, [params]);
	};
}
