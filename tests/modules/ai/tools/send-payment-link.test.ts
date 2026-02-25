import { describe, expect, it, vi } from "vitest";
import { createSendPaymentLinkTool } from "@/modules/ai/tools/send-payment-link";
import { asUserId } from "@/modules/kernel/domain";

describe("createSendPaymentLinkTool", () => {
	it("calls getPaymentLink with userId", async () => {
		const getPaymentLink = vi
			.fn()
			.mockResolvedValue({ status: "success", url: "https://example.com/pay" });
		const tool = createSendPaymentLinkTool({
			userId: asUserId("user-1"),
			getPaymentLink,
		});

		const result = await tool.execute({ message: "Ready" });

		expect(getPaymentLink).toHaveBeenCalledWith({
			userId: "user-1",
		});
		expect(result).toEqual({
			status: "success",
			url: "https://example.com/pay",
		});
	});

	it("summarizes successful model output", () => {
		const tool = createSendPaymentLinkTool({
			userId: asUserId("user-1"),
			getPaymentLink: vi.fn(),
		});

		const summary = tool.toModelOutput?.({
			input: { message: "Let's go" },
			output: { status: "success", url: "https://example.com/pay" },
		});

		expect(summary).toEqual({
			type: "text",
			value: "Payment link generated: https://example.com/pay",
		});
	});

	it("summarizes failure model output", () => {
		const tool = createSendPaymentLinkTool({
			userId: asUserId("user-1"),
			getPaymentLink: vi.fn(),
		});

		const summary = tool.toModelOutput?.({
			input: { message: "Let's go" },
			output: { status: "failure" },
		});

		expect(summary).toEqual({
			type: "text",
			value: "Unable to generate payment link right now.",
		});
	});

	it("includes error reason in failure model output when present", () => {
		const tool = createSendPaymentLinkTool({
			userId: asUserId("user-1"),
			getPaymentLink: vi.fn(),
		});

		const summary = tool.toModelOutput?.({
			input: { message: "Let's go" },
			output: { status: "failure", error: "invite_expired" },
		});

		expect(summary).toEqual({
			type: "text",
			value:
				"Unable to generate payment link right now. Reason: invite_expired",
		});
	});
});
