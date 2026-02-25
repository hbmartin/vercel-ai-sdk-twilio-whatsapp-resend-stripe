import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchWelcomeData } from "@/app/welcome/actions";
import { maskEmail, maskPhone } from "@/app/welcome/masking";
import { IdValidationError } from "@/modules/kernel/domain";
import { CheckoutSessionNotFoundError } from "@/modules/memberships/domain";

const mocks = vi.hoisted(() => ({
	isStripeConfigured: vi.fn(),
	getMembershipUseCasesIfConfigured: vi.fn(),
	getWelcomePageData: vi.fn(),
}));

vi.mock("@/app/composition/memberships", () => ({
	getMembershipUseCasesIfConfigured: mocks.getMembershipUseCasesIfConfigured,
}));

vi.mock("@/modules/memberships/config/server", () => ({
	isStripeConfigured: mocks.isStripeConfigured,
}));

beforeEach(() => {
	mocks.isStripeConfigured.mockReset();
	mocks.getMembershipUseCasesIfConfigured.mockReset();
	mocks.getWelcomePageData.mockReset();

	mocks.isStripeConfigured.mockReturnValue(true);
	mocks.getMembershipUseCasesIfConfigured.mockReturnValue({
		getWelcomePageData: mocks.getWelcomePageData,
	});
});

describe("maskEmail", () => {
	it("masks the local part, keeping first character and domain", () => {
		expect(maskEmail("nina@example.com")).toBe("n***@example.com");
	});

	it("preserves single-character local parts", () => {
		expect(maskEmail("n@example.com")).toBe("n***@example.com");
	});

	it("handles long local parts", () => {
		expect(maskEmail("longusername@test.io")).toBe("l***@test.io");
	});

	it("returns *** for degenerate inputs", () => {
		expect(maskEmail("")).toBe("***");
		expect(maskEmail("noatsign")).toBe("***");
	});
});

describe("maskPhone", () => {
	it("masks E164 phone numbers keeping country code and last 4", () => {
		expect(maskPhone("+15555555555")).toBe("+1***5555");
	});

	it("handles numbers without + prefix", () => {
		expect(maskPhone("15555555555")).toBe("1***5555");
	});

	it("handles short international numbers", () => {
		expect(maskPhone("+441234")).toBe("***");
	});

	it("returns *** for very short inputs", () => {
		expect(maskPhone("123")).toBe("***");
	});
});

describe("fetchWelcomeData", () => {
	it("returns not_found for invalid session ids", async () => {
		const result = await fetchWelcomeData({ sessionId: "" });

		expect(result).toEqual({ status: "not_found" });
	});

	it("returns not_configured when stripe is not configured", async () => {
		mocks.isStripeConfigured.mockReturnValue(false);

		const result = await fetchWelcomeData({ sessionId: "cs_test" });

		expect(result).toEqual({ status: "not_configured" });
	});

	it("returns not_configured when membership use cases are unavailable", async () => {
		mocks.getMembershipUseCasesIfConfigured.mockReturnValue(undefined);

		const result = await fetchWelcomeData({ sessionId: "cs_test" });

		expect(result).toEqual({ status: "not_configured" });
	});

	it("returns processing when membership is still processing", async () => {
		mocks.getWelcomePageData.mockResolvedValue({ status: "processing" });

		const result = await fetchWelcomeData({ sessionId: "cs_test" });

		expect(result).toEqual({ status: "processing" });
	});

	it("returns a friendly message when the use case reports an error", async () => {
		mocks.getWelcomePageData.mockResolvedValue({
			status: "error",
			error: "checkout failed",
		});

		const result = await fetchWelcomeData({ sessionId: "cs_test" });

		expect(result).toEqual({
			status: "error",
			errorMessage: "We encountered an error processing your membership.",
			errorType: "subscription_failed",
		});
	});

	it("returns ready data with ISO dates", async () => {
		const trialEndDate = new Date("2024-01-02T00:00:00.000Z");
		const renewalDate = new Date("2024-02-02T00:00:00.000Z");

		mocks.getWelcomePageData.mockResolvedValue({
			status: "ready",
			data: {
				userName: "Nina",
				userEmail: "nina@example.com",
				userPhone: "+15555555555",
				tierName: "Core",
				tierBenefits: ["Priority support"],
				renewalDate,
				trialEndDate,
				receiptUrl: null,
				whatsappQrImageUrl: "data:image/png;base64,abc",
				whatsappUrl: "https://wa.me/15555555555",
			},
		});

		const result = await fetchWelcomeData({ sessionId: "cs_test" });

		expect(result).toEqual({
			status: "ready",
			data: {
				userName: "Nina",
				userEmail: "n***@example.com",
				userPhone: "+1***5555",
				tierName: "Core",
				tierBenefits: ["Priority support"],
				renewalDate: renewalDate.toISOString(),
				trialEndDate: trialEndDate.toISOString(),
				receiptUrl: null,
				whatsappQrImageUrl: "data:image/png;base64,abc",
				whatsappUrl: "https://wa.me/15555555555",
			},
		});
	});

	it("returns not_found when session id format is invalid", async () => {
		const invalidSessionId =
			"JM_uMMv_i7gOgbJCKNsXKMokpWVo9GTmLVX81jVb1AERBIve7qEI3NPwHEijdmibPX";

		mocks.getWelcomePageData.mockRejectedValue(
			new IdValidationError(
				"StripeCheckoutSessionId",
				invalidSessionId,
				'StripeCheckoutSessionId must start with "cs_"',
			),
		);

		const result = await fetchWelcomeData({
			sessionId: invalidSessionId,
		});

		expect(result).toEqual({ status: "not_found" });
	});

	it("returns unknown error for non-checkout id validation failures", async () => {
		mocks.getWelcomePageData.mockRejectedValue(
			new IdValidationError(
				"MembershipSubscriptionId",
				"msub_invalid",
				'MembershipSubscriptionId must start with "msub_"',
			),
		);

		const result = await fetchWelcomeData({ sessionId: "cs_test" });

		expect(result).toEqual({
			status: "error",
			errorType: "unknown",
			errorMessage: "We encountered an error processing your membership.",
		});
	});

	it("returns not_found when checkout session is missing", async () => {
		mocks.getWelcomePageData.mockRejectedValue(
			new CheckoutSessionNotFoundError("cs_missing"),
		);

		const result = await fetchWelcomeData({ sessionId: "cs_missing" });

		expect(result).toEqual({ status: "not_found" });
	});
});
