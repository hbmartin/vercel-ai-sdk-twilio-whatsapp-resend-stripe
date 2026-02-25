"use client";

import { useEffect, useState } from "react";
import { brandHomepageUrl, brandName } from "@/modules/branding/config/shared";
import { fetchInviteData } from "./actions";
import { InvitePage } from "./invite-page";
import type { InvitePageData } from "./types";

interface InviteClientProps {
	token: string;
	checkoutError?: string | undefined;
}

const errorTitles: Record<InvitePageData.ErrorType, string> = {
	expired: "Invite Expired",
	revoked: "Invite Revoked",
	already_used: "Invite Already Used",
	user_exists: "User Already Exists",
	active_subscription: "Subscription Active",
	not_found: "Invalid Invite",
	not_configured: "Coming Soon",
	unknown: "Something Went Wrong",
};

export function InviteClient({ token, checkoutError }: InviteClientProps) {
	const [result, setResult] = useState<InvitePageData.ClientResult>({
		status: "loading",
	});

	useEffect(() => {
		let isActive = true;

		setResult({ status: "loading" });

		const loadInvite = async () => {
			const response = await fetchInviteData({ token });
			if (!isActive) {
				return;
			}
			setResult(response);
		};

		loadInvite().catch((err) => {
			if (!isActive) {
				return;
			}
			const message =
				err instanceof Error && err.message
					? err.message
					: "Unable to load invite. Please try again.";
			setResult({
				status: "error",
				errorType: "unknown",
				errorMessage: message,
			});
		});

		return () => {
			isActive = false;
		};
	}, [token]);

	if (result.status === "loading") {
		return (
			<div className="flex min-h-screen items-center justify-center bg-neutral-dark px-4">
				<div className="h-8 w-48 animate-pulse rounded bg-neutral-dark-surface" />
			</div>
		);
	}

	if (result.status === "error") {
		return (
			<div className="flex min-h-screen items-center justify-center bg-neutral-dark px-4">
				<div className="w-full max-w-md text-center">
					<div className="mb-8">
						<h1 className="mb-4 font-bold text-3xl text-neutral-light">
							{errorTitles[result.errorType]}
						</h1>
						<p className="text-lg text-neutral-light/70">
							{result.errorMessage}
						</p>
					</div>
					{brandHomepageUrl && brandName ? (
						<a
							className="inline-block rounded-lg bg-brand px-6 py-3 font-semibold text-brand-foreground transition-colors hover:bg-brand-hover"
							href={brandHomepageUrl}
						>
							Visit {brandName}
						</a>
					) : null}
				</div>
			</div>
		);
	}

	return (
		<InvitePage
			checkoutError={checkoutError}
			inviteName={result.inviteName}
			tiers={result.tiers}
			token={token}
		/>
	);
}
