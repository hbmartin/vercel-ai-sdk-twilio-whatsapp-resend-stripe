import { z } from "zod";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { UserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import type { OnboardingProfile, OnboardingRecord } from "../../domain";
import type { PaymentLinkProvider } from "../ports/payment-link-provider";
import type { UserRepository } from "../ports/user-repository";

const paymentLinkResultSchema = z.discriminatedUnion("status", [
	z.object({ status: z.literal("none") }),
	z.object({ status: z.literal("success"), url: z.string() }),
	z.object({ status: z.literal("failed") }),
]);

export const completeOnboardingResultSchema = z.discriminatedUnion("outcome", [
	z.object({
		outcome: z.literal("saved"),
		paymentLink: paymentLinkResultSchema,
	}),
	z.object({ outcome: z.literal("not_found") }),
	z.object({ outcome: z.literal("error"), error: z.string() }),
]);

export namespace CompleteOnboarding {
	export interface Params {
		userId: UserId;
		profile: OnboardingProfile;
		summary: string;
	}

	export type Result = z.infer<typeof completeOnboardingResultSchema>;
}

interface CompleteOnboardingDependencies {
	userRepository: UserRepository;
	clock: Clock;
	logger: Logger;
	paymentLinkProvider?: PaymentLinkProvider;
}

type PaymentLinkResult = Extract<
	CompleteOnboarding.Result,
	{ outcome: "saved" }
>["paymentLink"];

async function fetchPaymentLinkResult(params: {
	userId: UserId;
	logger: Logger;
	paymentLinkProvider: PaymentLinkProvider | undefined;
}): Promise<PaymentLinkResult> {
	if (!params.paymentLinkProvider) {
		params.logger.info({
			event: "complete_onboarding.payment_link_fetch_skipped",
			details: { userId: params.userId, reason: "provider_missing" },
		});
		return { status: "none" };
	}

	params.logger.info({
		event: "complete_onboarding.payment_link_fetch_started",
		details: { userId: params.userId },
	});
	try {
		const result = await params.paymentLinkProvider.fetchPaymentLinkUrl(
			params.userId,
		);
		if (result.status === "success") {
			params.logger.info({
				event: "complete_onboarding.payment_link_fetch_succeeded",
				details: { userId: params.userId, paymentLinkUrl: result.url },
			});
			return { status: "success", url: result.url };
		}
		params.logger.error({
			event: "complete_onboarding.payment_link_fetch_failed",
			error: result.error ?? "Payment link returned failure status",
			details: { userId: params.userId },
		});
		return { status: "failed" };
	} catch (error) {
		params.logger.error({
			event: "complete_onboarding.payment_link_fetch_failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error instanceof Error ? error : undefined,
			details: { userId: params.userId },
		});
		return { status: "failed" };
	}
}

export function createCompleteOnboarding(
	dependencies: CompleteOnboardingDependencies,
) {
	return async function completeOnboarding(
		params: CompleteOnboarding.Params,
	): Promise<CompleteOnboarding.Result> {
		try {
			const onboardingRecord: OnboardingRecord = {
				profile: params.profile,
				metadata: {
					completedAt: dependencies.clock.now().toISOString(),
					version: 1,
				},
			};

			const saveResult =
				await dependencies.userRepository.saveOnboardingProfile({
					id: params.userId,
					onboardingProfile: onboardingRecord,
					onboardingSummary: params.summary,
				});

			if (saveResult.outcome !== "saved") {
				return saveResult;
			}

			const paymentLink = await fetchPaymentLinkResult({
				userId: params.userId,
				logger: dependencies.logger,
				paymentLinkProvider: dependencies.paymentLinkProvider,
			});
			return { outcome: "saved" as const, paymentLink };
		} catch (error) {
			return {
				outcome: "error" as const,
				error: error instanceof Error ? error.message : "Unknown error",
			};
		}
	};
}
