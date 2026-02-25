import type { InferUITool, UIMessage } from "ai";
import { z } from "zod";
import type {
	AppUsage,
	createListUpcomingEventsTool,
	createRsvpToEventTool,
	createSendPaymentLinkTool,
} from "@/modules/ai";
import { messageSourceLabelSchema } from "@/modules/kernel/domain";
import type { Suggestion } from "@/modules/suggestions";

export type { Attachment } from "@/modules/kernel/domain";

export const messageMetadataSchema = z.object({
	createdAt: z.string(),
	source: messageSourceLabelSchema.optional(),
});

export type MessageMetadata = z.infer<typeof messageMetadataSchema>;

type listUpcomingEventsTool = InferUITool<
	ReturnType<typeof createListUpcomingEventsTool>
>;
type rsvpToEventTool = InferUITool<ReturnType<typeof createRsvpToEventTool>>;
type sendPaymentLinkTool = InferUITool<
	ReturnType<typeof createSendPaymentLinkTool>
>;

// biome-ignore lint/style/useConsistentTypeDefinitions: required for UITools constraint
export type ChatTools = {
	listUpcomingEvents: listUpcomingEventsTool;
	rsvpToEvent: rsvpToEventTool;
	sendPaymentLink: sendPaymentLinkTool;
};

// biome-ignore lint/style/useConsistentTypeDefinitions: required for build
export type CustomUIDataTypes = {
	textDelta: string;
	imageDelta: string;
	sheetDelta: string;
	codeDelta: string;
	suggestion: Suggestion;
	appendMessage: string;
	id: string;
	title: string;
	clear: null;
	finish: null;
	usage: AppUsage;
};

export type ChatMessage = UIMessage<
	MessageMetadata,
	CustomUIDataTypes,
	ChatTools
>;
