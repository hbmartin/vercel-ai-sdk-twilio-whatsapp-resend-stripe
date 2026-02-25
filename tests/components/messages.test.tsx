import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Messages } from "@/components/messages";
import type { ChatMessage } from "@/modules/chats/domain";

const useMessagesMock = vi.fn();

vi.mock("@/hooks/use-messages", () => ({
	useMessages: () => useMessagesMock(),
}));

vi.mock("@/components/message", () => ({
	PreviewMessage: ({ message }: { message: { id: string } }) => (
		<div data-testid="preview-message">{message.id}</div>
	),
	ThinkingMessage: () => <div data-testid="thinking-message" />,
}));

function buildMessage(params: { id: string; createdAt?: string }): ChatMessage {
	return {
		id: params.id,
		role: "assistant",
		parts: [{ type: "text", text: params.id }],
		metadata: params.createdAt ? { createdAt: params.createdAt } : undefined,
	};
}

function countSeparators(container: HTMLElement): number {
	return container.querySelectorAll(
		"span.shrink-0.text-muted-foreground.text-xs",
	).length;
}

describe("Messages", () => {
	beforeEach(() => {
		useMessagesMock.mockReturnValue({
			containerRef: { current: null },
			endRef: { current: null },
			isAtBottom: true,
			scrollToBottom: vi.fn(),
			hasSentMessage: false,
		});
	});

	it("renders separators for the first message and when hour boundary changes", () => {
		const { container } = render(
			<Messages
				messages={[
					buildMessage({ id: "m1", createdAt: "2026-02-22T12:05:00.000Z" }),
					buildMessage({ id: "m2", createdAt: "2026-02-22T13:10:00.000Z" }),
				]}
				status="ready"
			/>,
		);

		expect(countSeparators(container)).toBe(2);
		expect(screen.getAllByTestId("preview-message")).toHaveLength(2);
	});

	it("does not render an additional separator within the same hour", () => {
		const { container } = render(
			<Messages
				messages={[
					buildMessage({ id: "m1", createdAt: "2026-02-22T12:05:00.000Z" }),
					buildMessage({ id: "m2", createdAt: "2026-02-22T12:45:00.000Z" }),
				]}
				status="ready"
			/>,
		);

		expect(countSeparators(container)).toBe(1);
		expect(screen.getAllByTestId("preview-message")).toHaveLength(2);
	});

	it("renders a separator when current message has createdAt and previous message does not", () => {
		const { container } = render(
			<Messages
				messages={[
					buildMessage({ id: "m1" }),
					buildMessage({ id: "m2", createdAt: "2026-02-22T12:45:00.000Z" }),
				]}
				status="ready"
			/>,
		);

		expect(countSeparators(container)).toBe(1);
		expect(screen.getAllByTestId("preview-message")).toHaveLength(2);
	});

	it("does not render separators for entries without createdAt", () => {
		const { container } = render(
			<Messages
				messages={[buildMessage({ id: "m1" }), buildMessage({ id: "m2" })]}
				status="ready"
			/>,
		);

		expect(countSeparators(container)).toBe(0);
		expect(screen.getAllByTestId("preview-message")).toHaveLength(2);
	});
});
