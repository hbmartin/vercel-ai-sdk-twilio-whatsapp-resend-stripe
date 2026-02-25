"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { completeEnrollment } from "./actions";
import type { EnrollmentState } from "./types";

const errorMessagesByStatus: Partial<
	Record<EnrollmentState["status"], string>
> = {
	invalid: "Invalid code format. Please check and try again.",
	auth_failed: "Password confirmation failed.",
	totp_invalid: "Invalid authenticator code.",
	update_failed: "Enrollment failed. Please try again.",
	failed: "Enrollment failed. Please try again.",
};

export function EnrollmentClient(params: {
	token: string;
	secret: string;
	otpAuthUri: string;
	qrCodeDataUrl: string;
}) {
	const router = useRouter();
	const [state, action, isPending] = useActionState<EnrollmentState, FormData>(
		completeEnrollment,
		{ status: "idle" },
	);

	useEffect(() => {
		if (state.status === "success") {
			router.push("/admin");
			router.refresh();
		}
	}, [state.status, router]);

	const errorMessage = errorMessagesByStatus[state.status];

	return (
		<div className="mx-auto max-w-xl p-8">
			<h1 className="mb-4 font-semibold text-2xl">Set up authenticator app</h1>
			<p className="mb-2 text-sm">
				Scan this QR code with your authenticator app:
			</p>
			<Image
				alt="TOTP QR Code"
				className="mx-auto rounded"
				height={256}
				src={params.qrCodeDataUrl}
				width={256}
			/>
			<p className="mt-2 text-sm">Manual key: {params.secret}</p>
			<form action={action} className="mt-6 flex flex-col gap-3">
				<input name="token" type="hidden" value={params.token} />
				<input
					className="rounded border px-3 py-2"
					name="password"
					placeholder="Confirm your password"
					required
					type="password"
				/>
				<input
					className="rounded border px-3 py-2"
					inputMode="numeric"
					maxLength={6}
					name="totpCode"
					pattern="[0-9]{6}"
					placeholder="123456"
					required
				/>
				{errorMessage && (
					<p className="text-destructive text-sm" role="alert">
						{errorMessage}
					</p>
				)}
				<button
					className="rounded bg-primary px-3 py-2 text-primary-foreground disabled:opacity-50"
					disabled={isPending || state.status === "success"}
					type="submit"
				>
					Enable TOTP
				</button>
			</form>
		</div>
	);
}
