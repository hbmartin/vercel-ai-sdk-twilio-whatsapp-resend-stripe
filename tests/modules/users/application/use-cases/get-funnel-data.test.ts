import { describe, expect, it, vi } from "vitest";
import type { NormalizedEmail } from "@/modules/kernel";
import {
	asUserId,
	toE164PhoneNumber,
	toUserName,
} from "@/modules/kernel/domain";
import type { UserStatus } from "@/modules/users";
import type { FunnelUserRow } from "@/modules/users/application/ports/user-repository";
import {
	classifyStage,
	createGetFunnelData,
	type GetFunnelDataDependencies,
} from "@/modules/users/application/use-cases/get-funnel-data";

function buildRow(overrides: Partial<FunnelUserRow> = {}): FunnelUserRow {
	return {
		id: asUserId("user-1"),
		name: toUserName("Test User"),
		email: "test@example.com" as NormalizedEmail,
		phone: toE164PhoneNumber("+15551234567"),
		status: "pre_payment" as UserStatus,
		onboardingProfile: null,
		lastMessageAt: null,
		subscriptionStatus: null,
		...overrides,
	};
}

describe("classifyStage", () => {
	it("returns 'activated' when no messages and no onboarding profile", () => {
		expect(classifyStage(buildRow())).toBe("activated");
	});

	it("returns 'onboarding' when has messages but no onboarding profile", () => {
		expect(classifyStage(buildRow({ lastMessageAt: new Date() }))).toBe(
			"onboarding",
		);
	});

	it("returns 'awaiting_trial' when has onboarding profile and pending payment status", () => {
		expect(
			classifyStage(
				buildRow({
					onboardingProfile: {
						profile: { industryExpertise: ["tech"] },
						metadata: { completedAt: "2025-01-01T00:00:00Z", version: 1 },
					},
					status: "pre_payment",
				}),
			),
		).toBe("awaiting_trial");
	});

	it("returns 'awaiting_trial' when has onboarding and payment_link_sending status", () => {
		expect(
			classifyStage(
				buildRow({
					onboardingProfile: {
						profile: { industryExpertise: ["tech"] },
						metadata: { completedAt: "2025-01-01T00:00:00Z", version: 1 },
					},
					status: "payment_link_sending",
				}),
			),
		).toBe("awaiting_trial");
	});

	it("returns 'checkout_started' when status is payment_link_sent", () => {
		expect(classifyStage(buildRow({ status: "payment_link_sent" }))).toBe(
			"checkout_started",
		);
	});

	it("returns 'started_trial' when subscription is trialing", () => {
		expect(classifyStage(buildRow({ subscriptionStatus: "trialing" }))).toBe(
			"started_trial",
		);
	});

	it("returns 'paid' when subscription is active", () => {
		expect(classifyStage(buildRow({ subscriptionStatus: "active" }))).toBe(
			"paid",
		);
	});

	it("returns 'billing_issue' for past_due subscription", () => {
		expect(classifyStage(buildRow({ subscriptionStatus: "past_due" }))).toBe(
			"billing_issue",
		);
	});

	it("returns 'billing_issue' for unpaid subscription", () => {
		expect(classifyStage(buildRow({ subscriptionStatus: "unpaid" }))).toBe(
			"billing_issue",
		);
	});

	it("returns 'billing_issue' for incomplete subscription", () => {
		expect(classifyStage(buildRow({ subscriptionStatus: "incomplete" }))).toBe(
			"billing_issue",
		);
	});

	it("returns 'billing_issue' for incomplete_expired subscription", () => {
		expect(
			classifyStage(buildRow({ subscriptionStatus: "incomplete_expired" })),
		).toBe("billing_issue");
	});

	it("returns 'billing_issue' for paused subscription", () => {
		expect(classifyStage(buildRow({ subscriptionStatus: "paused" }))).toBe(
			"billing_issue",
		);
	});

	it("returns 'closed' for canceled subscription", () => {
		expect(classifyStage(buildRow({ subscriptionStatus: "canceled" }))).toBe(
			"closed",
		);
	});

	it("returns 'closed' when status is revoked", () => {
		expect(classifyStage(buildRow({ status: "revoked" }))).toBe("closed");
	});

	it("returns 'closed' when status is expired", () => {
		expect(classifyStage(buildRow({ status: "expired" }))).toBe("closed");
	});

	it("closed takes priority over subscription status", () => {
		expect(
			classifyStage(
				buildRow({
					status: "revoked",
					subscriptionStatus: "active",
				}),
			),
		).toBe("closed");
	});

	it("closed takes priority over billing_issue subscription status", () => {
		expect(
			classifyStage(
				buildRow({
					status: "revoked",
					subscriptionStatus: "past_due",
				}),
			),
		).toBe("closed");
	});

	it("billing_issue takes priority over onboarding profile", () => {
		expect(
			classifyStage(
				buildRow({
					subscriptionStatus: "past_due",
					onboardingProfile: {
						profile: { industryExpertise: ["tech"] },
						metadata: { completedAt: "2025-01-01T00:00:00Z", version: 1 },
					},
				}),
			),
		).toBe("billing_issue");
	});
});

describe("createGetFunnelData", () => {
	it("groups users by stage and computes stats", async () => {
		const fixedNow = new Date("2026-02-25T12:00:00.000Z");
		const rows: FunnelUserRow[] = [
			buildRow({ id: asUserId("u1") }),
			buildRow({ id: asUserId("u2"), lastMessageAt: new Date() }),
			buildRow({
				id: asUserId("u3"),
				onboardingProfile: {
					profile: { industryExpertise: ["tech"] },
					metadata: { completedAt: "2025-01-01T00:00:00Z", version: 1 },
				},
				status: "pre_payment",
			}),
			buildRow({
				id: asUserId("u4"),
				subscriptionStatus: "active",
			}),
			buildRow({ id: asUserId("u5"), status: "revoked" }),
		];

		const userRepository: GetFunnelDataDependencies["userRepository"] = {
			listExternalUsersForFunnel: vi.fn().mockResolvedValue(rows),
		};
		const clock: GetFunnelDataDependencies["clock"] = {
			now: vi.fn().mockReturnValue(fixedNow),
		};

		const getFunnelData = createGetFunnelData({ userRepository, clock });
		const result = await getFunnelData();

		expect(result.stats.total).toBe(5);
		expect(result.stats.activated).toBe(1);
		expect(result.stats.onboarding).toBe(1);
		expect(result.stats.awaitingTrial).toBe(1);
		expect(result.stats.paid).toBe(1);
		expect(result.stats.closed).toBe(1);
		expect(result.stats.checkoutStarted).toBe(0);
		expect(result.stats.startedTrial).toBe(0);
		expect(result.stats.billingIssue).toBe(0);

		expect(result.byStage.activated).toHaveLength(1);
		expect(result.byStage.activated[0].id).toBe("u1");
		expect(result.byStage.activated[0].stage).toBe("activated");
		expect(result.generatedAtIso).toBe(fixedNow.toISOString());
	});

	it("returns empty groups when no users", async () => {
		const userRepository: GetFunnelDataDependencies["userRepository"] = {
			listExternalUsersForFunnel: vi.fn().mockResolvedValue([]),
		};
		const clock: GetFunnelDataDependencies["clock"] = {
			now: vi.fn().mockReturnValue(new Date("2026-02-25T12:00:00.000Z")),
		};

		const getFunnelData = createGetFunnelData({ userRepository, clock });
		const result = await getFunnelData();

		expect(result.stats.total).toBe(0);
		expect(result.byStage.activated).toHaveLength(0);
		expect(result.byStage.closed).toHaveLength(0);
	});
});
