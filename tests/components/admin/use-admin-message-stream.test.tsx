import { act, render, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAdminMessageStream } from "@/components/admin/messages/use-admin-message-stream";
import { asChatId, type ChatId, type ChatMessage } from "@/modules/chats";

interface HarnessProps {
	chatId: ChatId;
	initialMessages?: ChatMessage[];
	isSending?: boolean;
	onNewMessages?: (messages: ChatMessage[]) => void;
}

function StreamHarness({
	chatId,
	initialMessages = [],
	isSending = false,
	onNewMessages,
}: HarnessProps) {
	const [messages, setMessages] = useState(initialMessages);

	useAdminMessageStream({
		chatId,
		isSending,
		messages,
		setMessages,
		onNewMessages,
	});

	return null;
}

const buildMessage = (id: string, text: string): ChatMessage => ({
	id,
	role: "assistant",
	parts: [{ type: "text", text }],
});

class MockEventSource {
	onmessage: ((event: MessageEvent<string>) => void) | null = null;
	onerror: ((event: Event) => void) | null = null;
	closed = false;
	readonly url: string;

	static instances: MockEventSource[] = [];

	constructor(url: string) {
		this.url = url;
		MockEventSource.instances.push(this);
	}

	close() {
		this.closed = true;
	}
}

describe("useAdminMessageStream", () => {
	beforeEach(() => {
		MockEventSource.instances = [];
		vi.stubGlobal(
			"EventSource",
			MockEventSource as unknown as typeof EventSource,
		);
	});

	it("opens the stream and merges incoming snapshots", async () => {
		const chatId = asChatId("chat-1");
		const onNewMessages = vi.fn();
		const initialMessages = [buildMessage("m1", "Voice note")];
		const streamed = [buildMessage("m1", "Voice transcript")];

		const stream = render(
			<StreamHarness
				chatId={chatId}
				initialMessages={initialMessages}
				onNewMessages={onNewMessages}
			/>,
		);

		expect(MockEventSource.instances).toHaveLength(1);
		expect(MockEventSource.instances[0]?.url).toBe(
			"/api/admin/messages/chat-1/stream",
		);

		await act(async () => {
			MockEventSource.instances[0]?.onmessage?.({
				data: JSON.stringify({
					type: "data-admin-messages",
					data: { messages: streamed },
				}),
			} as MessageEvent<string>);
		});

		await waitFor(() => {
			expect(onNewMessages).toHaveBeenCalledWith(streamed);
		});

		stream.unmount();
		expect(MockEventSource.instances[0]?.closed).toBe(true);
	});

	it("merges back-to-back events without dropping messages", async () => {
		const chatId = asChatId("chat-1");
		const onNewMessages = vi.fn();
		const initialMessages = [buildMessage("m1", "First")];
		const firstStreamed = [buildMessage("m2", "Second")];
		const secondStreamed = [buildMessage("m3", "Third")];

		render(
			<StreamHarness
				chatId={chatId}
				initialMessages={initialMessages}
				onNewMessages={onNewMessages}
			/>,
		);

		await act(async () => {
			MockEventSource.instances[0]?.onmessage?.({
				data: JSON.stringify({
					type: "data-admin-messages",
					data: { messages: firstStreamed },
				}),
			} as MessageEvent<string>);
			MockEventSource.instances[0]?.onmessage?.({
				data: JSON.stringify({
					type: "data-admin-messages",
					data: { messages: secondStreamed },
				}),
			} as MessageEvent<string>);
		});

		await waitFor(() => {
			expect(onNewMessages).toHaveBeenCalledWith([
				buildMessage("m1", "First"),
				buildMessage("m2", "Second"),
				buildMessage("m3", "Third"),
			]);
		});
	});

	it("ignores payloads with no new messages", async () => {
		const chatId = asChatId("chat-1");
		const onNewMessages = vi.fn();
		const initialMessages = [buildMessage("m1", "Message")];

		render(
			<StreamHarness
				chatId={chatId}
				initialMessages={initialMessages}
				onNewMessages={onNewMessages}
			/>,
		);

		await act(async () => {
			MockEventSource.instances[0]?.onmessage?.({
				data: JSON.stringify({
					type: "data-admin-messages",
					data: { messages: initialMessages },
				}),
			} as MessageEvent<string>);
		});

		await waitFor(() => {
			expect(onNewMessages).not.toHaveBeenCalled();
		});
	});

	it("does not initialize stream while sending", () => {
		render(<StreamHarness chatId={asChatId("chat-1")} isSending={true} />);

		expect(MockEventSource.instances).toHaveLength(0);
	});
});
