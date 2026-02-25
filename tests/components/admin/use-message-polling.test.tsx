import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useMessagePolling } from "@/components/admin/messages/use-message-polling";
import { asChatId, type ChatId, type ChatMessage } from "@/modules/chats";

const { getAdminChatMessagesMock } = vi.hoisted(() => ({
	getAdminChatMessagesMock: vi.fn(),
}));

vi.mock("@/app/admin/actions/chat", () => ({
	getAdminChatMessages: getAdminChatMessagesMock,
}));

interface HarnessProps {
	chatId: ChatId;
	isSending?: boolean;
	messages?: ChatMessage[];
	setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
	onNewMessages?: (messages: ChatMessage[]) => void;
}

function MessagePollingHarness({
	chatId,
	isSending = false,
	messages = [],
	setMessages,
	onNewMessages,
}: HarnessProps) {
	useMessagePolling({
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

describe("useMessagePolling", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("polls and merges new messages", async () => {
		vi.useFakeTimers();
		const setMessages = vi.fn();
		const onNewMessages = vi.fn();
		const chatId = asChatId("chat-1");
		const existing = [buildMessage("m1", "First")];
		const polled = [buildMessage("m2", "Second")];

		getAdminChatMessagesMock.mockResolvedValue({
			success: true,
			messages: polled,
		});

		try {
			render(
				<MessagePollingHarness
					chatId={chatId}
					messages={existing}
					onNewMessages={onNewMessages}
					setMessages={setMessages}
				/>,
			);

			await act(async () => {
				await vi.advanceTimersByTimeAsync(5000);
			});

			expect(getAdminChatMessagesMock).toHaveBeenCalledWith(chatId);
			expect(setMessages).toHaveBeenCalledTimes(1);

			const updater = setMessages.mock.calls[0]?.[0];
			expect(typeof updater).toBe("function");

			const mergedMessages = updater(existing);
			expect(mergedMessages).toEqual([...existing, ...polled]);
			expect(onNewMessages).toHaveBeenCalledWith(mergedMessages);
		} finally {
			vi.useRealTimers();
		}
	});

	it("updates existing messages when polled content changes", async () => {
		vi.useFakeTimers();
		const setMessages = vi.fn();
		const chatId = asChatId("chat-1");
		const existing = [buildMessage("m1", "Voice note")];
		const polled = [buildMessage("m1", "Voice note transcript")];

		getAdminChatMessagesMock.mockResolvedValue({
			success: true,
			messages: polled,
		});

		try {
			render(
				<MessagePollingHarness
					chatId={chatId}
					messages={existing}
					setMessages={setMessages}
				/>,
			);

			await act(async () => {
				await vi.advanceTimersByTimeAsync(5000);
			});

			expect(getAdminChatMessagesMock).toHaveBeenCalledWith(chatId);
			const updater = setMessages.mock.calls[0]?.[0];
			expect(typeof updater).toBe("function");

			const mergedMessages = updater(existing);
			expect(mergedMessages).toEqual(polled);
		} finally {
			vi.useRealTimers();
		}
	});

	it("does not update state after unmount when poll resolves later", async () => {
		vi.useFakeTimers();
		const setMessages = vi.fn();
		const chatId = asChatId("chat-1");
		let resolvePoll:
			| ((value: { success: true; messages: ChatMessage[] }) => void)
			| undefined;

		getAdminChatMessagesMock.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolvePoll = resolve;
				}),
		);

		try {
			const { unmount } = render(
				<MessagePollingHarness chatId={chatId} setMessages={setMessages} />,
			);

			await act(async () => {
				await vi.advanceTimersByTimeAsync(5000);
			});

			expect(getAdminChatMessagesMock).toHaveBeenCalledTimes(1);
			unmount();

			await act(async () => {
				resolvePoll?.({
					success: true,
					messages: [buildMessage("m2", "Second")],
				});
				await Promise.resolve();
			});

			expect(setMessages).not.toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});

	it("logs failed polls when action returns unsuccessful result", async () => {
		vi.useFakeTimers();
		const setMessages = vi.fn();
		const chatId = asChatId("chat-1");
		const errorSpy = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);

		getAdminChatMessagesMock.mockResolvedValue({
			success: false,
			error: "something failed",
			messages: [],
		});

		try {
			render(
				<MessagePollingHarness chatId={chatId} setMessages={setMessages} />,
			);

			await act(async () => {
				await vi.advanceTimersByTimeAsync(5000);
			});

			expect(errorSpy).toHaveBeenCalledWith(
				"[AdminChat] Failed to poll messages",
				expect.objectContaining({
					chatId,
					error: "something failed",
				}),
			);
			expect(setMessages).not.toHaveBeenCalled();
		} finally {
			errorSpy.mockRestore();
			vi.useRealTimers();
		}
	});
});
