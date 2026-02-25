import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { brandName } from "@/modules/branding";
import { WelcomeClient } from "./welcome-client";

const WELCOME_PAGE_TITLE = brandName ? `Welcome | ${brandName}` : "Welcome";

export const metadata: Metadata = {
	title: WELCOME_PAGE_TITLE,
};

interface WelcomePageProps {
	searchParams: Promise<{ session_id?: string }>;
}

export default function WelcomePage(props: WelcomePageProps) {
	return (
		<Suspense
			fallback={
				<div className="flex min-h-screen items-center justify-center bg-[#1A1A1A] px-4">
					<div className="h-8 w-48 animate-pulse rounded bg-[#2A2A2A]" />
				</div>
			}
		>
			<WelcomePageContent {...props} />
		</Suspense>
	);
}

async function WelcomePageContent(props: WelcomePageProps) {
	const searchParams = await props.searchParams;
	const sessionId = searchParams.session_id;

	if (!sessionId) {
		redirect("/");
	}

	return <WelcomeClient sessionId={sessionId} />;
}
