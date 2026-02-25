import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { Suspense } from "react";
import { buildTotpUri, getEnrollmentState } from "@/app/(auth)/totp";
import { EnrollmentClient } from "./ui";

interface TotpEnrollmentPageProps {
	params: Promise<{ token: string }>;
}

export default function TotpEnrollmentPage(props: TotpEnrollmentPageProps) {
	return (
		<Suspense
			fallback={
				<div className="mx-auto max-w-xl p-8">
					<div className="h-7 w-64 animate-pulse rounded bg-muted" />
				</div>
			}
		>
			<TotpEnrollmentContent {...props} />
		</Suspense>
	);
}

export async function TotpEnrollmentContent({
	params,
}: TotpEnrollmentPageProps) {
	const { token } = await params;
	const state = await getEnrollmentState(token);
	if (!state) {
		notFound();
	}

	const otpAuthUri = buildTotpUri({ email: state.email, secret: state.secret });
	const qrCodeDataUrl = await QRCode.toDataURL(otpAuthUri, { width: 256 });

	return (
		<EnrollmentClient
			otpAuthUri={otpAuthUri}
			qrCodeDataUrl={qrCodeDataUrl}
			secret={state.secret}
			token={token}
		/>
	);
}
