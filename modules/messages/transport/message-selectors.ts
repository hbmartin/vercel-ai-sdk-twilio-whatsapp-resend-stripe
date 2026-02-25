import type { AssistantModelMessage, ToolModelMessage, UIMessage } from "ai";

type ResponseMessageWithoutId = ToolModelMessage | AssistantModelMessage;
type ResponseMessage = ResponseMessageWithoutId & { id: string };

export function getMostRecentUserMessage(
	messages: UIMessage[],
): UIMessage | undefined {
	return messages.findLast((message) => message.role === "user");
}

export function getTrailingMessageId({
	messages,
}: {
	messages: ResponseMessage[];
}): string | null {
	const trailingMessage = messages.at(-1);

	if (!trailingMessage) {
		return null;
	}

	return trailingMessage.id;
}
