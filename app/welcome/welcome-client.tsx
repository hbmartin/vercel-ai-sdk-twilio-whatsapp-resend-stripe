"use client";

import Image from "next/image";
import Link from "next/link";
import { type ReactElement, useEffect, useState } from "react";
import { brandHomepageUrl, brandName } from "@/modules/branding/config/shared";
import { fetchWelcomeData } from "./actions";
import type { WelcomePageData } from "./types";

const REFRESH_INTERVAL_MS = 5000;
const WHATSAPP_REDIRECT_SESSION_KEY_PREFIX = "welcome-whatsapp-redirected:";

interface WelcomeClientProps {
	sessionId: string;
}

export function WelcomeClient({ sessionId }: WelcomeClientProps) {
	const result = useWelcomeData(sessionId);
	useWhatsAppImmediateRedirect({ result, sessionId });

	return renderWelcomeContent(result);
}

interface UseWhatsAppImmediateRedirectParams {
	result: WelcomePageData.ClientResult;
	sessionId: string;
}

function useWhatsAppImmediateRedirect({
	result,
	sessionId,
}: UseWhatsAppImmediateRedirectParams): void {
	const whatsappUrl =
		result.status === "ready" ? result.data.whatsappUrl : undefined;

	useEffect(() => {
		if (!whatsappUrl) {
			return;
		}

		if (hasRedirectedThisSession(sessionId)) {
			return;
		}

		markRedirectedForSession(sessionId);
		window.location.assign(whatsappUrl);
	}, [sessionId, whatsappUrl]);
}

function getRedirectSessionStorageKey(sessionId: string): string {
	return `${WHATSAPP_REDIRECT_SESSION_KEY_PREFIX}${sessionId}`;
}

function hasRedirectedThisSession(sessionId: string): boolean {
	const redirectSessionKey = getRedirectSessionStorageKey(sessionId);
	try {
		return window.sessionStorage.getItem(redirectSessionKey) === "1";
	} catch {
		return false;
	}
}

function markRedirectedForSession(sessionId: string): void {
	const redirectSessionKey = getRedirectSessionStorageKey(sessionId);
	try {
		window.sessionStorage.setItem(redirectSessionKey, "1");
	} catch {
		// Ignore storage write failures and still continue with redirect.
	}
}

function useWelcomeData(sessionId: string): WelcomePageData.ClientResult {
	const [result, setResult] = useState<WelcomePageData.ClientResult>({
		status: "loading",
	});

	useEffect(() => {
		let isActive = true;
		let refreshTimer: ReturnType<typeof setTimeout> | undefined;

		const scheduleRefresh = () => {
			refreshTimer = setTimeout(loadWelcomeData, REFRESH_INTERVAL_MS);
		};

		const handleResponse = (response: WelcomePageData.ClientResult) => {
			if (!isActive) {
				return;
			}
			setResult(response);

			if (response.status === "processing") {
				scheduleRefresh();
			}
		};

		const handleError = () => {
			if (!isActive) {
				return;
			}
			setResult({
				status: "error",
				errorType: "unknown",
				errorMessage: "Failed to load welcome data. Please refresh the page.",
			});
		};

		const loadWelcomeData = async () => {
			try {
				const response = await fetchWelcomeData({ sessionId });
				handleResponse(response);
			} catch {
				handleError();
			}
		};

		loadWelcomeData().catch(handleError);
		return () => {
			isActive = false;
			if (refreshTimer) {
				clearTimeout(refreshTimer);
			}
		};
	}, [sessionId]);

	return result;
}

type ClientResultRenderer<S extends WelcomePageData.ClientResultStatus> = (
	result: Extract<WelcomePageData.ClientResult, { status: S }>,
) => ReactElement;

const clientResultRenderers: {
	[S in WelcomePageData.ClientResultStatus]: ClientResultRenderer<S>;
} = {
	loading: () => <LoadingView />,
	not_configured: () => <NotConfiguredView />,
	not_found: () => <NotFoundView />,
	processing: () => <ProcessingView />,
	error: (result) => <ErrorView errorMessage={result.errorMessage} />,
	ready: (result) => <ReadyView data={result.data} />,
};

function renderWelcomeContent<S extends WelcomePageData.ClientResultStatus>(
	result: Extract<WelcomePageData.ClientResult, { status: S }>,
): ReactElement {
	const renderer = clientResultRenderers[result.status];
	return renderer(result);
}

function LoadingView(): ReactElement {
	return (
		<div className="flex min-h-screen items-center justify-center bg-neutral-dark px-4">
			<div className="h-8 w-48 animate-pulse rounded bg-neutral-dark-surface" />
		</div>
	);
}

function NotConfiguredView(): ReactElement {
	return (
		<div className="flex min-h-screen items-center justify-center bg-neutral-dark px-4">
			<div className="text-center text-neutral-light">
				<h1 className="mb-4 font-bold text-2xl">Coming Soon</h1>
				<p>Membership system is not configured.</p>
			</div>
		</div>
	);
}

function NotFoundView(): ReactElement {
	return (
		<div className="flex min-h-screen items-center justify-center bg-neutral-dark px-4">
			<div className="text-center text-neutral-light">
				<h1 className="mb-4 font-bold text-2xl">Session Not Found</h1>
				<p className="mb-6">
					We couldn&apos;t find your checkout session. Please try again or
					contact support.
				</p>
				{brandHomepageUrl && brandName ? (
					<a
						className="inline-block rounded-lg bg-brand px-6 py-3 font-semibold text-brand-foreground"
						href={brandHomepageUrl}
					>
						Visit {brandName}
					</a>
				) : null}
			</div>
		</div>
	);
}

function ProcessingView(): ReactElement {
	return (
		<div className="flex min-h-screen items-center justify-center bg-neutral-dark px-4">
			<div className="text-center text-neutral-light">
				<div className="mb-6 inline-block h-12 w-12 animate-spin rounded-full border-4 border-brand border-t-transparent" />
				<h1 className="mb-4 font-bold text-2xl">Processing Your Membership</h1>
				<p className="mb-6">
					Please wait while we set up your account. This page will refresh
					automatically.
				</p>
			</div>
		</div>
	);
}

interface ErrorViewProps {
	errorMessage: string;
}

function ErrorView({ errorMessage }: ErrorViewProps): ReactElement {
	return (
		<div className="flex min-h-screen items-center justify-center bg-neutral-dark px-4">
			<div className="text-center text-neutral-light">
				<h1 className="mb-4 font-bold text-2xl">Something Went Wrong</h1>
				<p className="mb-6">{errorMessage}</p>
				{brandHomepageUrl ? (
					<a
						className="inline-block rounded-lg bg-brand px-6 py-3 font-semibold text-brand-foreground"
						href={brandHomepageUrl}
					>
						Contact Support
					</a>
				) : null}
			</div>
		</div>
	);
}

interface ReadyViewProps {
	data: WelcomePageData.ReadyData;
}

function ReadyView({ data }: ReadyViewProps): ReactElement {
	return (
		<div className="min-h-screen bg-neutral-dark px-4 py-12">
			<div className="mx-auto max-w-2xl">
				<div className="mb-12 text-center">
					<div className="mb-6 inline-flex h-16 w-16 items-center justify-center rounded-full bg-brand">
						<svg
							className="h-8 w-8 text-brand-foreground"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								d="M5 13l4 4L19 7"
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
							/>
						</svg>
					</div>
					<h1 className="mb-4 font-bold text-4xl text-neutral-light">
						{brandName ? `Welcome to ${brandName}` : "Welcome"}
					</h1>
					<p className="text-brand text-xl">{data.tierName} Member</p>
				</div>

				<div className="mb-8 rounded-xl bg-neutral-dark-surface p-6">
					<h3 className="mb-4 font-semibold text-lg text-neutral-light">
						Your {brandName} access is now active.
					</h3>
					<h3 className="mb-4 font-semibold text-md text-neutral-light">
						Here's what I can do for you:
					</h3>
					<ul className="space-y-2">
						{data.tierBenefits.map((benefit) => (
							<li
								className="flex items-center gap-2 text-neutral-light/80"
								key={benefit}
							>
								<span className="text-brand">•</span>
								{benefit}
							</li>
						))}
					</ul>
				</div>

				<div className="rounded-xl bg-neutral-dark-surface p-6 text-center">
					<h2 className="mb-4 font-semibold text-lg text-neutral-light">
						Message me on WhatsApp any time.
					</h2>
					{data.whatsappQrImageUrl && (
						<div className="mb-6 hidden justify-center md:flex">
							<p className="mb-6 text-neutral-light/70">
								Scan the QR code below or click the button to start a
								conversation
							</p>
							<Image
								alt="WhatsApp QR Code"
								className="rounded-lg"
								height={200}
								src={data.whatsappQrImageUrl}
								width={200}
							/>
						</div>
					)}
					{data.whatsappUrl && (
						<Link
							aria-label="Open WhatsApp"
							className="inline-block rounded-lg bg-[#25D366] px-6 py-3 font-semibold text-white transition-colors hover:bg-[#20BD5A]"
							href={data.whatsappUrl}
							rel="noopener noreferrer"
							target="_blank"
						>
							Open WhatsApp
						</Link>
					)}
				</div>
			</div>
		</div>
	);
}
