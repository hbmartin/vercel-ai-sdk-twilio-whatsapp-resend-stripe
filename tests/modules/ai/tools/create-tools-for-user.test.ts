import { describe, expect, it, vi } from "vitest";
import { createToolsForUser } from "@/modules/ai/tools";
import { asUserId } from "@/modules/kernel/domain";
import type { OnboardingRecord } from "@/modules/users";

const completedOnboardingProfile: OnboardingRecord = {
	profile: {
		industryExpertise: ["fintech"],
		connectionPreferences: "founders",
		socialStyle: "intimate dinners",
		geographicPreferences: ["NYC"],
		dietaryRestrictions: "none",
		conversationTopics: ["AI"],
	},
	metadata: {
		completedAt: "2025-01-01T00:00:00Z",
		version: 1,
	},
};

const testOnboardingSummary =
	"A fintech-focused investor who prefers intimate dinners.";

const defaultDeps = {
	completeOnboarding: vi.fn(),
};

describe("createToolsForUser", () => {
	describe("active onboarded user", () => {
		const activeUser = {
			id: asUserId("user-1"),
			status: "active" as const,
			onboardingProfile: completedOnboardingProfile,
			onboardingSummary: testOnboardingSummary,
		};

		it("includes listUpcomingEvents when dep is provided", () => {
			const listUpcomingEvents = vi.fn();
			const tools = createToolsForUser({
				user: activeUser,
				...defaultDeps,
				listUpcomingEvents,
			});
			expect(tools["listUpcomingEvents"]).toBeDefined();
		});

		it("excludes listUpcomingEvents when dep is omitted", () => {
			const tools = createToolsForUser({ user: activeUser, ...defaultDeps });
			expect(tools["listUpcomingEvents"]).toBeUndefined();
		});

		it("includes rsvpToEvent when dep is provided", () => {
			const rsvpToEvent = vi.fn();
			const tools = createToolsForUser({
				user: activeUser,
				...defaultDeps,
				rsvpToEvent,
			});
			expect(tools["rsvpToEvent"]).toBeDefined();
		});

		it("excludes rsvpToEvent when dep is omitted", () => {
			const tools = createToolsForUser({ user: activeUser, ...defaultDeps });
			expect(tools["rsvpToEvent"]).toBeUndefined();
		});

		it("excludes sendPaymentLink for active users", () => {
			const tools = createToolsForUser({
				user: activeUser,
				...defaultDeps,
				getPaymentLink: vi.fn(),
			});
			expect(tools["sendPaymentLink"]).toBeUndefined();
		});

		it("excludes completeOnboarding for onboarded users", () => {
			const tools = createToolsForUser({
				user: activeUser,
				...defaultDeps,
			});
			expect(tools["completeOnboarding"]).toBeUndefined();
		});

		it("includes requestIntro when dependency is provided", () => {
			const requestIntroduction = vi.fn();
			const tools = createToolsForUser({
				user: activeUser,
				...defaultDeps,
				requestIntroduction,
			});
			expect(tools["requestIntro"]).toBeDefined();
		});

		it("excludes requestIntro when dependency is omitted", () => {
			const tools = createToolsForUser({
				user: activeUser,
				...defaultDeps,
			});
			expect(tools["requestIntro"]).toBeUndefined();
		});
	});

	describe("onboarding-incomplete user", () => {
		const onboardingUser = {
			id: asUserId("user-onboard"),
			status: "active" as const,
			onboardingProfile: undefined,
			onboardingSummary: undefined,
		};

		it("returns only completeOnboarding when deps are available", () => {
			const tools = createToolsForUser({
				user: onboardingUser,
				...defaultDeps,
				listUpcomingEvents: vi.fn(),
				rsvpToEvent: vi.fn(),
			});

			expect(tools["completeOnboarding"]).toBeDefined();
			expect(tools["listUpcomingEvents"]).toBeUndefined();
			expect(tools["rsvpToEvent"]).toBeUndefined();
		});

		it("includes completeOnboarding when user has profile but no summary", () => {
			const tools = createToolsForUser({
				user: {
					...onboardingUser,
					onboardingProfile: completedOnboardingProfile,
					onboardingSummary: undefined,
				},
				...defaultDeps,
			});

			expect(tools["completeOnboarding"]).toBeDefined();
		});
	});

	describe("pre-payment user", () => {
		const pendingUser = {
			id: asUserId("user-2"),
			status: "pre_payment" as const,
			onboardingProfile: completedOnboardingProfile,
			onboardingSummary: testOnboardingSummary,
		};

		it("includes sendPaymentLink when dep is provided", () => {
			const tools = createToolsForUser({
				user: pendingUser,
				...defaultDeps,
				getPaymentLink: vi.fn(),
			});
			expect(tools["sendPaymentLink"]).toBeDefined();
		});

		it("excludes sendPaymentLink when dep is omitted", () => {
			const tools = createToolsForUser({
				user: pendingUser,
				...defaultDeps,
			});
			expect(tools["sendPaymentLink"]).toBeUndefined();
		});

		it("excludes event tools for pending payment users", () => {
			const tools = createToolsForUser({
				user: pendingUser,
				...defaultDeps,
				listUpcomingEvents: vi.fn(),
				rsvpToEvent: vi.fn(),
			});
			expect(tools["listUpcomingEvents"]).toBeUndefined();
			expect(tools["rsvpToEvent"]).toBeUndefined();
		});
	});

	describe("payment_link_sending user", () => {
		const pendingUser = {
			id: asUserId("user-3"),
			status: "payment_link_sending" as const,
			onboardingProfile: completedOnboardingProfile,
			onboardingSummary: testOnboardingSummary,
		};

		it("includes sendPaymentLink when dep is provided", () => {
			const tools = createToolsForUser({
				user: pendingUser,
				...defaultDeps,
				getPaymentLink: vi.fn(),
			});
			expect(tools["sendPaymentLink"]).toBeDefined();
		});

		it("excludes sendPaymentLink when dep is omitted", () => {
			const tools = createToolsForUser({
				user: pendingUser,
				...defaultDeps,
			});
			expect(tools["sendPaymentLink"]).toBeUndefined();
		});

		it("excludes event tools for pending payment users", () => {
			const tools = createToolsForUser({
				user: pendingUser,
				...defaultDeps,
				listUpcomingEvents: vi.fn(),
				rsvpToEvent: vi.fn(),
			});
			expect(tools["listUpcomingEvents"]).toBeUndefined();
			expect(tools["rsvpToEvent"]).toBeUndefined();
		});
	});

	describe("payment_link_sent user", () => {
		const pendingUser = {
			id: asUserId("user-4"),
			status: "payment_link_sent" as const,
			onboardingProfile: completedOnboardingProfile,
			onboardingSummary: testOnboardingSummary,
		};

		it("includes sendPaymentLink when dep is provided", () => {
			const tools = createToolsForUser({
				user: pendingUser,
				...defaultDeps,
				getPaymentLink: vi.fn(),
			});
			expect(tools["sendPaymentLink"]).toBeDefined();
		});

		it("excludes sendPaymentLink when dep is omitted", () => {
			const tools = createToolsForUser({
				user: pendingUser,
				...defaultDeps,
			});
			expect(tools["sendPaymentLink"]).toBeUndefined();
		});

		it("excludes event tools for pending payment users", () => {
			const tools = createToolsForUser({
				user: pendingUser,
				...defaultDeps,
				listUpcomingEvents: vi.fn(),
				rsvpToEvent: vi.fn(),
			});
			expect(tools["listUpcomingEvents"]).toBeUndefined();
			expect(tools["rsvpToEvent"]).toBeUndefined();
		});
	});
});
