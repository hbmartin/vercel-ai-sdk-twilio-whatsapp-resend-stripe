"use client";

import { CheckCircle } from "lucide-react";
import { useState, useTransition } from "react";
import { brandName } from "@/modules/branding/config/shared";
import type {
	MembershipInvite,
	MembershipTier,
	MembershipTierId,
} from "@/modules/memberships/domain";
import { startCheckout } from "./actions";

type InviteSummary = Pick<MembershipInvite, "name">;

interface InvitePageProps {
	inviteName: InviteSummary["name"];
	tiers: MembershipTier[];
	token: string;
	checkoutError?: string | undefined;
}

const checkoutErrorMessages = {
	expired: "This invite has expired. Please request a new invite.",
	revoked: "This invite has been revoked. Please request a new invite.",
	already_used:
		"This invite has already been used. Contact support if you need help.",
	active_subscription:
		"An active subscription already exists for this email. Contact support if you need help.",
	not_found: "Invalid invite link. Please verify the link and try again.",
	invalid_link: "Invalid invite link. Please verify the link and try again.",
	invalid_tier: "The selected membership tier is no longer available.",
	session_exists:
		"A checkout session is already in progress. Complete or cancel it to continue.",
	stripe_unavailable:
		"Checkout is temporarily unavailable. Please try again in a moment.",
	stripe_session_invalid:
		"We couldn't start checkout. Please refresh and try again.",
	stripe_session_persist_failed:
		"We couldn't start checkout. Please refresh and try again.",
	not_configured: "Checkout is currently unavailable. Please try again later.",
	unknown: "We couldn't start checkout. Please try again.",
} as const satisfies Record<string, string>;

type CheckoutErrorCode = keyof typeof checkoutErrorMessages;

function isCheckoutErrorCode(value: string): value is CheckoutErrorCode {
	return Object.hasOwn(checkoutErrorMessages, value);
}

function resolveInitialCheckoutError(
	checkoutError?: string | undefined,
): string | null {
	if (!checkoutError) {
		return null;
	}

	if (!isCheckoutErrorCode(checkoutError)) {
		return checkoutErrorMessages.unknown;
	}

	return checkoutErrorMessages[checkoutError];
}

interface SelectionState {
	tierId: MembershipTierId | undefined;
	error: string | null | undefined;
}

export function InvitePage({
	inviteName,
	tiers,
	token,
	checkoutError,
}: InvitePageProps) {
	const [selection, setSelection] = useState<SelectionState>({
		tierId: tiers[0]?.id,
		error: resolveInitialCheckoutError(checkoutError),
	});
	const [isPending, startTransition] = useTransition();

	const selectedTier = tiers.find((t) => t.id === selection.tierId);

	const handleSelectTier = (tierId: MembershipTierId) => {
		setSelection({ tierId, error: undefined });
	};

	const handleCheckout = () => {
		const { tierId } = selection;
		if (!tierId) {
			setSelection((prev) => ({
				...prev,
				error: "Please select a membership tier",
			}));
			return;
		}

		startTransition(async () => {
			const { error } = await startCheckout({ token, tierId });
			if (error) {
				setSelection((prev) => ({ ...prev, error }));
			}
		});
	};

	return (
		<div className="min-h-screen bg-neutral-dark px-4 py-12">
			<div className="mx-auto max-w-4xl">
				<div className="mb-12 text-center">
					<h1 className="mb-4 font-bold text-4xl text-neutral-light">
						{brandName ? `Welcome to ${brandName}` : "Welcome"}
					</h1>
					{inviteName && (
						<p className="mb-2 text-brand text-xl">Hello, {inviteName}</p>
					)}
					<p className="text-lg text-neutral-light/70">
						You&apos;ve been invited to join our exclusive network. Choose your
						membership tier below to begin your
						{selectedTier ? ` ${selectedTier.trialDays}-day` : ""} Free Access
						Pass.
					</p>
				</div>

				<div className="mb-8 grid gap-6 md:grid-cols-2">
					{tiers.map((tier) => (
						<button
							className={`rounded-xl p-6 text-left transition-all ${
								selection.tierId === tier.id
									? "border-2 border-brand bg-neutral-dark-surface"
									: "border-2 border-transparent bg-neutral-dark-surface/50 hover:bg-neutral-dark-surface"
							}`}
							key={tier.id}
							onClick={() => handleSelectTier(tier.id)}
							type="button"
						>
							<div className="mb-4 flex items-start justify-between">
								<div>
									<h3 className="mb-1 font-bold text-neutral-light text-xl">
										{tier.name}
									</h3>
									<p className="text-2xl text-brand">{tier.displayPrice}</p>
									<p className="text-neutral-light/50 text-sm">
										{tier.billingPeriod} billing
									</p>
								</div>
								{selection.tierId === tier.id && (
									<CheckCircle className="h-6 w-6 text-brand" />
								)}
							</div>

							<div className="mb-4 rounded-lg bg-neutral-dark/50 p-3">
								<p className="text-brand text-sm">
									{tier.trialDays}-day Free Access Pass
								</p>
							</div>

							<ul className="space-y-2">
								{tier.benefits.map((benefit, index) => (
									<li
										className="flex items-center gap-2 text-neutral-light/80 text-sm"
										key={`${tier.id}-benefit-${index}`}
									>
										<span className="text-brand">•</span>
										{benefit}
									</li>
								))}
							</ul>
						</button>
					))}
				</div>

				{selection.error && (
					<div className="mb-6 rounded-lg bg-red-900/20 p-4 text-center text-red-400">
						{selection.error}
					</div>
				)}

				<div className="text-center">
					<button
						className="inline-block rounded-lg bg-brand px-8 py-4 font-semibold text-brand-foreground text-lg transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
						disabled={isPending || !selection.tierId}
						onClick={handleCheckout}
						type="button"
					>
						{isPending
							? "Redirecting to checkout..."
							: "Start Your Free Access Pass"}
					</button>
					<p className="mt-4 text-neutral-light/50 text-sm">
						You won&apos;t be charged until your Free Access Pass ends. Cancel
						anytime.
					</p>
				</div>
			</div>
		</div>
	);
}
