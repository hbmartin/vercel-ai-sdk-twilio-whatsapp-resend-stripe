"use client";

import { useSearchParams } from "next/navigation";
import {
	Suspense,
	useActionState,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";

import { AuthForm } from "@/components/auth-form";
import { SubmitButton } from "@/components/submit-button";
import { toast } from "@/components/toast";
import { type LoginActionState, login, verifyTotp } from "../actions";

function getRetryAfterMessage(params: {
	genericMessage: string;
	retryMessagePrefix: string;
	retryAfterSeconds?: number;
}): string {
	if (params.retryAfterSeconds === undefined) {
		return params.genericMessage;
	}

	return `${params.retryMessagePrefix} Try again in ${params.retryAfterSeconds} seconds.`;
}

function LoginContent() {
	const searchParams = useSearchParams();
	const redirectUrl = searchParams.get("redirectUrl") ?? "/";

	const [email, setEmail] = useState("");

	const [state, formAction] = useActionState<LoginActionState, FormData>(
		login,
		{
			status: "idle",
		},
	);
	const [totpState, totpAction] = useActionState<LoginActionState, FormData>(
		verifyTotp,
		{ status: "idle" },
	);

	useEffect(() => {
		if (state.status === "failed") {
			toast({
				type: "error",
				description: "Invalid credentials!",
			});
		} else if (state.status === "invalid_data") {
			toast({
				type: "error",
				description: "Failed validating your submission!",
			});
		} else if (state.status === "locked_out") {
			toast({
				type: "error",
				description: getRetryAfterMessage({
					genericMessage:
						"Too many failed attempts. Try again in a few minutes.",
					retryMessagePrefix: "Too many failed attempts.",
					retryAfterSeconds: state.retryAfterSeconds,
				}),
			});
		}
	}, [state]);

	useEffect(() => {
		if (totpState.status === "failed") {
			toast({ type: "error", description: "Invalid authenticator code." });
		}
		if (totpState.status === "locked_out") {
			toast({
				type: "error",
				description: getRetryAfterMessage({
					genericMessage:
						"Too many failed authenticator attempts. Try again in a few minutes.",
					retryMessagePrefix: "Too many failed authenticator attempts.",
					retryAfterSeconds: totpState.retryAfterSeconds,
				}),
			});
		}
	}, [totpState]);

	const handleSubmit = (formData: FormData) => {
		const emailValue = formData.get("email");
		if (typeof emailValue === "string") {
			setEmail(emailValue);
		}
		formAction(formData);
	};

	const totpFormRef = useRef<HTMLFormElement>(null);
	const totpInputRef = useCallback((node: HTMLInputElement | null) => {
		node?.focus();
	}, []);

	const isTotpRequired = state.status === "totp_required";
	const isEnrollmentRequired = state.status === "enrollment_required";

	return (
		<div className="flex h-dvh w-screen items-start justify-center bg-background pt-12 md:items-center md:pt-0">
			<div className="flex w-full max-w-md flex-col gap-12 overflow-hidden rounded-2xl">
				<div className="flex flex-col items-center justify-center gap-2 px-4 text-center sm:px-16">
					<h3 className="font-semibold text-xl dark:text-zinc-50">Sign In</h3>
					<p className="text-gray-500 text-sm dark:text-zinc-400">
						{isTotpRequired
							? "Enter your authenticator app code"
							: "Use your email and password to sign in"}
					</p>
				</div>
				{isTotpRequired ? (
					<form
						action={totpAction}
						className="flex flex-col gap-4 px-4 sm:px-16"
						ref={totpFormRef}
					>
						<input name="redirectUrl" type="hidden" value={redirectUrl} />
						<input
							autoComplete="one-time-code"
							className="w-full rounded-md border px-3 py-2"
							inputMode="numeric"
							maxLength={6}
							name="totpCode"
							onChange={(e) => {
								if (e.target.value.length === 6) {
									totpFormRef.current?.requestSubmit();
								}
							}}
							pattern="\d{6}"
							placeholder="123456"
							ref={totpInputRef}
							required
						/>
						<SubmitButton isSuccessful={false}>Verify code</SubmitButton>
					</form>
				) : (
					<AuthForm action={handleSubmit} defaultEmail={email}>
						{isEnrollmentRequired && (
							<div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-amber-800 text-sm dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
								TOTP setup required. Check your email for an enrollment link.
							</div>
						)}
						<SubmitButton disabled={isEnrollmentRequired} isSuccessful={false}>
							Continue
						</SubmitButton>
					</AuthForm>
				)}
			</div>
		</div>
	);
}

export default function Page() {
	return (
		<Suspense>
			<LoginContent />
		</Suspense>
	);
}
