import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { brandName } from "@/modules/branding";
import { InviteCheckoutErrorPage } from "./checkout-error-page";

const INVITE_PAGE_TITLE = brandName ? `Invite | ${brandName}` : "Invite";

export const metadata: Metadata = {
	title: INVITE_PAGE_TITLE,
};

interface InvitePageProps {
	params: Promise<{ token: string }>;
	searchParams: Promise<{ error?: string | string[] | undefined }>;
}

export default function InviteTokenPage(props: InvitePageProps) {
	return (
		<Suspense
			fallback={
				<div className="flex min-h-screen items-center justify-center bg-[#1A1A1A] px-4">
					<div className="h-8 w-48 animate-pulse rounded bg-[#2A2A2A]" />
				</div>
			}
		>
			<InviteTokenContent {...props} />
		</Suspense>
	);
}

export async function InviteTokenContent(props: InvitePageProps) {
	const [params, searchParams] = await Promise.all([
		props.params,
		props.searchParams,
	]);
	const errorParam = searchParams.error;
	const checkoutError =
		typeof errorParam === "string" ? errorParam : errorParam?.[0];

	if (!checkoutError) {
		redirect(`/invite/${params.token}/checkout`);
	}

	return (
		<InviteCheckoutErrorPage
			checkoutError={checkoutError}
			token={params.token}
		/>
	);
}
