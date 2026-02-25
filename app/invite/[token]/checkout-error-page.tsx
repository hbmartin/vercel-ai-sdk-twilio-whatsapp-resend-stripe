import { brandHomepageUrl, brandName } from "@/modules/branding/config/shared";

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
	return value in checkoutErrorMessages;
}

function resolveCheckoutErrorMessage(checkoutError: string): string {
	if (isCheckoutErrorCode(checkoutError)) {
		return checkoutErrorMessages[checkoutError];
	}
	return checkoutErrorMessages.unknown;
}

interface InviteCheckoutErrorPageProps {
	token: string;
	checkoutError: string;
}

export function InviteCheckoutErrorPage({
	token,
	checkoutError,
}: InviteCheckoutErrorPageProps) {
	return (
		<div className="flex min-h-screen items-center justify-center bg-neutral-dark px-4">
			<div className="w-full max-w-xl rounded-xl bg-neutral-dark-surface p-8 text-center">
				<h1 className="mb-4 font-bold text-3xl text-neutral-light">
					Checkout unavailable
				</h1>
				<p className="mb-8 text-lg text-neutral-light/70">
					{resolveCheckoutErrorMessage(checkoutError)}
				</p>
				<div className="flex flex-col items-center gap-3">
					<a
						className="inline-flex rounded-lg bg-brand px-6 py-3 font-semibold text-brand-foreground transition-colors hover:bg-brand-hover"
						href={`/invite/${token}/checkout`}
					>
						Try checkout again
					</a>
					{brandHomepageUrl && brandName ? (
						<a
							className="inline-flex rounded-lg border border-neutral-light/20 px-6 py-3 font-semibold text-neutral-light transition-colors hover:bg-neutral-dark"
							href={brandHomepageUrl}
						>
							Visit {brandName}
						</a>
					) : null}
				</div>
			</div>
		</div>
	);
}
