import { describe, expect, it } from "vitest";
import { resolveInviteDisplayStatus } from "@/components/admin/invites/invite-status-resolver";

describe("resolveInviteDisplayStatus", () => {
	describe("non-active invite statuses", () => {
		it("returns pre_payment with yellow color", () => {
			const result = resolveInviteDisplayStatus({
				status: "pre_payment",
				hasCompletedOnboarding: false,
				latestSubscriptionStatus: null,
			});
			expect(result).toEqual({
				label: "pre_payment",
				className: "bg-yellow-500/20 text-yellow-400",
			});
		});

		it("returns payment_link_sending with orange color", () => {
			const result = resolveInviteDisplayStatus({
				status: "payment_link_sending",
				hasCompletedOnboarding: false,
				latestSubscriptionStatus: null,
			});
			expect(result).toEqual({
				label: "payment_link_sending",
				className: "bg-orange-500/20 text-orange-400",
			});
		});

		it("returns payment_link_sent with amber color", () => {
			const result = resolveInviteDisplayStatus({
				status: "payment_link_sent",
				hasCompletedOnboarding: false,
				latestSubscriptionStatus: null,
			});
			expect(result).toEqual({
				label: "payment_link_sent",
				className: "bg-amber-500/20 text-amber-400",
			});
		});

		it("returns expired with gray color", () => {
			const result = resolveInviteDisplayStatus({
				status: "expired",
				hasCompletedOnboarding: true,
				latestSubscriptionStatus: "active",
			});
			expect(result).toEqual({
				label: "expired",
				className: "bg-gray-500/20 text-gray-400",
			});
		});

		it("returns revoked with red color", () => {
			const result = resolveInviteDisplayStatus({
				status: "revoked",
				hasCompletedOnboarding: false,
				latestSubscriptionStatus: null,
			});
			expect(result).toEqual({
				label: "revoked",
				className: "bg-red-500/20 text-red-400",
			});
		});
	});

	describe("active invite with subscription status", () => {
		it("returns trialing with blue subscription color", () => {
			const result = resolveInviteDisplayStatus({
				status: "active",
				hasCompletedOnboarding: true,
				latestSubscriptionStatus: "trialing",
			});
			expect(result).toEqual({
				label: "trialing",
				className: "bg-blue-500/20 text-blue-400",
			});
		});

		it("returns active with green subscription color", () => {
			const result = resolveInviteDisplayStatus({
				status: "active",
				hasCompletedOnboarding: true,
				latestSubscriptionStatus: "active",
			});
			expect(result).toEqual({
				label: "active",
				className: "bg-green-500/20 text-green-400",
			});
		});

		it("returns past_due with yellow subscription color", () => {
			const result = resolveInviteDisplayStatus({
				status: "active",
				hasCompletedOnboarding: true,
				latestSubscriptionStatus: "past_due",
			});
			expect(result).toEqual({
				label: "past_due",
				className: "bg-yellow-500/20 text-yellow-400",
			});
		});

		it("returns canceled with gray subscription color", () => {
			const result = resolveInviteDisplayStatus({
				status: "active",
				hasCompletedOnboarding: true,
				latestSubscriptionStatus: "canceled",
			});
			expect(result).toEqual({
				label: "canceled",
				className: "bg-gray-500/20 text-gray-400",
			});
		});

		it("returns paused with purple subscription color", () => {
			const result = resolveInviteDisplayStatus({
				status: "active",
				hasCompletedOnboarding: false,
				latestSubscriptionStatus: "paused",
			});
			expect(result).toEqual({
				label: "paused",
				className: "bg-purple-500/20 text-purple-400",
			});
		});
	});

	describe("active invite without subscription", () => {
		it("returns onboarding_complete with teal color when onboarding is done", () => {
			const result = resolveInviteDisplayStatus({
				status: "active",
				hasCompletedOnboarding: true,
				latestSubscriptionStatus: null,
			});
			expect(result).toEqual({
				label: "onboarding_complete",
				className: "bg-teal-500/20 text-teal-400",
			});
		});

		it("returns onboarding_incomplete with slate color when onboarding is not done", () => {
			const result = resolveInviteDisplayStatus({
				status: "active",
				hasCompletedOnboarding: false,
				latestSubscriptionStatus: null,
			});
			expect(result).toEqual({
				label: "onboarding_incomplete",
				className: "bg-slate-500/20 text-slate-400",
			});
		});
	});
});
