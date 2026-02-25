import { beforeEach, describe, expect, it, vi } from "vitest";
import { asUserId } from "@/modules/kernel/domain";
import { createCompleteOnboarding } from "@/modules/users/application/use-cases/complete-onboarding";

const userId = asUserId("user-1");
const fixedDate = new Date("2025-06-01T12:00:00Z");
const clock = { now: () => fixedDate };
const logger = {
	debug: vi.fn(),
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
};

const validProfile = {
	industryExpertise: ["fintech", "AI"],
	connectionPreferences: "founders and investors",
	socialStyle: "intimate dinners",
	geographicPreferences: ["NYC", "SF"],
	dietaryRestrictions: "vegetarian",
	conversationTopics: ["AI philosophy", "markets"],
};

const validSummary =
	"A fintech founder who enjoys intimate dinners and AI conversations.";

describe("createCompleteOnboarding", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("constructs OnboardingRecord with clock timestamp and version", async () => {
		const saveOnboardingProfile = vi
			.fn()
			.mockResolvedValue({ outcome: "saved" });
		const userRepository = { saveOnboardingProfile } as never;

		const completeOnboarding = createCompleteOnboarding({
			userRepository,
			clock,
			logger,
		});

		await completeOnboarding({
			userId,
			profile: validProfile,
			summary: validSummary,
		});

		expect(saveOnboardingProfile).toHaveBeenCalledWith({
			id: userId,
			onboardingProfile: {
				profile: validProfile,
				metadata: {
					completedAt: "2025-06-01T12:00:00.000Z",
					version: 1,
				},
			},
			onboardingSummary: validSummary,
		});
	});

	it("returns not_found when user does not exist", async () => {
		const userRepository = {
			saveOnboardingProfile: vi
				.fn()
				.mockResolvedValue({ outcome: "not_found" }),
		} as never;

		const completeOnboarding = createCompleteOnboarding({
			userRepository,
			clock,
			logger,
		});

		const result = await completeOnboarding({
			userId,
			profile: validProfile,
			summary: validSummary,
		});

		expect(result).toEqual({ outcome: "not_found" });
	});

	it("returns saved without payment link when no provider", async () => {
		const userRepository = {
			saveOnboardingProfile: vi.fn().mockResolvedValue({ outcome: "saved" }),
		} as never;

		const completeOnboarding = createCompleteOnboarding({
			userRepository,
			clock,
			logger,
		});

		const result = await completeOnboarding({
			userId,
			profile: validProfile,
			summary: validSummary,
		});

		expect(result).toEqual({
			outcome: "saved",
			paymentLink: { status: "none" },
		});
		expect(logger.info).toHaveBeenCalledWith({
			event: "complete_onboarding.payment_link_fetch_skipped",
			details: { userId, reason: "provider_missing" },
		});
	});

	it("returns saved with payment link url when provider succeeds", async () => {
		const userRepository = {
			saveOnboardingProfile: vi.fn().mockResolvedValue({ outcome: "saved" }),
		} as never;

		const paymentLinkProvider = {
			fetchPaymentLinkUrl: vi.fn().mockResolvedValue({
				status: "success",
				url: "https://example.com/pay/abc",
			}),
		};

		const completeOnboarding = createCompleteOnboarding({
			userRepository,
			clock,
			logger,
			paymentLinkProvider,
		});

		const result = await completeOnboarding({
			userId,
			profile: validProfile,
			summary: validSummary,
		});

		expect(result).toEqual({
			outcome: "saved",
			paymentLink: { status: "success", url: "https://example.com/pay/abc" },
		});
		expect(logger.info).toHaveBeenCalledWith({
			event: "complete_onboarding.payment_link_fetch_started",
			details: { userId },
		});
		expect(logger.info).toHaveBeenCalledWith({
			event: "complete_onboarding.payment_link_fetch_succeeded",
			details: { userId, paymentLinkUrl: "https://example.com/pay/abc" },
		});
		expect(paymentLinkProvider.fetchPaymentLinkUrl).toHaveBeenCalledWith(
			userId,
		);
	});

	it("returns saved with payment link failed when provider returns failure", async () => {
		const userRepository = {
			saveOnboardingProfile: vi.fn().mockResolvedValue({ outcome: "saved" }),
		} as never;

		const paymentLinkProvider = {
			fetchPaymentLinkUrl: vi.fn().mockResolvedValue({
				status: "failure",
				error: "no active price",
			}),
		};

		const completeOnboarding = createCompleteOnboarding({
			userRepository,
			clock,
			logger,
			paymentLinkProvider,
		});

		const result = await completeOnboarding({
			userId,
			profile: validProfile,
			summary: validSummary,
		});

		expect(result).toEqual({
			outcome: "saved",
			paymentLink: { status: "failed" },
		});
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "complete_onboarding.payment_link_fetch_failed",
				error: "no active price",
			}),
		);
	});

	it("returns saved with payment link failed when provider throws Error", async () => {
		const userRepository = {
			saveOnboardingProfile: vi.fn().mockResolvedValue({ outcome: "saved" }),
		} as never;

		const paymentLinkError = new Error("Stripe timeout");
		const paymentLinkProvider = {
			fetchPaymentLinkUrl: vi.fn().mockRejectedValue(paymentLinkError),
		};

		const completeOnboarding = createCompleteOnboarding({
			userRepository,
			clock,
			logger,
			paymentLinkProvider,
		});

		const result = await completeOnboarding({
			userId,
			profile: validProfile,
			summary: validSummary,
		});

		expect(result).toEqual({
			outcome: "saved",
			paymentLink: { status: "failed" },
		});
		expect(logger.error).toHaveBeenCalledWith({
			event: "complete_onboarding.payment_link_fetch_failed",
			error: "Stripe timeout",
			exception: paymentLinkError,
			details: { userId },
		});
	});

	it("logs non-Error throw without exception object", async () => {
		const userRepository = {
			saveOnboardingProfile: vi.fn().mockResolvedValue({ outcome: "saved" }),
		} as never;

		const paymentLinkProvider = {
			fetchPaymentLinkUrl: vi.fn().mockRejectedValue("gateway unavailable"),
		};

		const completeOnboarding = createCompleteOnboarding({
			userRepository,
			clock,
			logger,
			paymentLinkProvider,
		});

		const result = await completeOnboarding({
			userId,
			profile: validProfile,
			summary: validSummary,
		});

		expect(result).toEqual({
			outcome: "saved",
			paymentLink: { status: "failed" },
		});
		expect(logger.error).toHaveBeenCalledWith({
			event: "complete_onboarding.payment_link_fetch_failed",
			error: "gateway unavailable",
			exception: undefined,
			details: { userId },
		});
	});

	it("returns error when saveOnboardingProfile throws", async () => {
		const userRepository = {
			saveOnboardingProfile: vi
				.fn()
				.mockRejectedValue(new Error("DB connection failed")),
		} as never;

		const completeOnboarding = createCompleteOnboarding({
			userRepository,
			clock,
			logger,
		});

		const result = await completeOnboarding({
			userId,
			profile: validProfile,
			summary: validSummary,
		});

		expect(result).toEqual({
			outcome: "error",
			error: "DB connection failed",
		});
	});

	it("returns unknown error when saveOnboardingProfile throws non-Error", async () => {
		const userRepository = {
			saveOnboardingProfile: vi.fn().mockRejectedValue("db exploded"),
		} as never;

		const completeOnboarding = createCompleteOnboarding({
			userRepository,
			clock,
			logger,
		});

		const result = await completeOnboarding({
			userId,
			profile: validProfile,
			summary: validSummary,
		});

		expect(result).toEqual({
			outcome: "error",
			error: "Unknown error",
		});
	});
});
