export function summarizeRequest(
	messages: ReadonlyArray<{ text: string }>,
): string {
	const firstMessage = messages[0]?.text ?? "";
	return firstMessage.length > 120
		? `${firstMessage.slice(0, 117)}...`
		: firstMessage;
}
