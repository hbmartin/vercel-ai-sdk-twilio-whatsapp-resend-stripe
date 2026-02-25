import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Chat } from "@/components/chat";
import type { ChatMessage } from "@/modules/chats/domain/message-types";

const sendMessage = vi.fn();

vi.mock("@ai-sdk/react", () => ({
	useChat: () => ({
		messages: [],
		setMessages: vi.fn(),
		sendMessage,
		status: "ready",
		stop: vi.fn(),
		regenerate: vi.fn(),
		resumeStream: vi.fn(),
	}),
}));

vi.mock("@/hooks/use-auto-resume", () => ({
	useAutoResume: () => {},
}));

vi.mock("@/hooks/use-message-polling", () => ({
	useMessagePolling: () => ({ permanentError: null }),
}));

vi.mock("@/app/admin/actions/chat", () => ({
	getChatMessages: vi.fn(),
}));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ refresh: vi.fn() }),
	useSearchParams: () => ({
		get: (key: string) => (key === "query" ? "Why is the sky blue?" : null),
	}),
}));

vi.mock("swr", () => ({
	default: () => ({ data: [] }),
	useSWRConfig: () => ({ mutate: vi.fn() }),
}));

describe("Chat", () => {
	it("sends a query param message and replaces history", async () => {
		const replaceSpy = vi.spyOn(window.history, "replaceState");

		render(
			<Chat
				autoResume={false}
				id="chat-123"
				initialChatModel="chat-model"
				initialMessages={[] as ChatMessage[]}
				isReadonly={true}
			/>,
		);

		await waitFor(() => {
			expect(sendMessage).toHaveBeenCalledWith({
				role: "user",
				parts: [{ type: "text", text: "Why is the sky blue?" }],
			});
		});

		expect(replaceSpy).toHaveBeenCalledWith({}, "", "/chat/chat-123");
	});
});
