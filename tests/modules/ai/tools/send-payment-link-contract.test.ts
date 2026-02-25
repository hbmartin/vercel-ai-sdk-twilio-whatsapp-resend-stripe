import { describe, expect, it } from "vitest";
import type { GetPaymentLinkParams } from "@/modules/ai/tools/send-payment-link-contract";
import { asUserId } from "@/modules/kernel/domain";

describe("send-payment-link-contract", () => {
	it("defines GetPaymentLinkParams with userId", () => {
		const params: GetPaymentLinkParams = { userId: asUserId("user-1") };
		expect(params.userId).toBe("user-1");
	});
});
