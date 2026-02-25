"use client";

import { Loader2, Mail } from "lucide-react";
import { useActionState, useEffect } from "react";
import {
	type SendTestEmailActionState,
	sendTestEmailAction,
} from "@/app/admin/actions";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";

interface SendTestEmailButtonProps {
	email: string;
}

const initialState: SendTestEmailActionState = {
	status: "idle",
};

const STATUS_TOAST_CONFIG: Record<
	Exclude<SendTestEmailActionState["status"], "idle" | "success">,
	string
> = {
	invalid_data: "Invalid email address.",
	failed: "Failed to send test email. Please try again.",
	send_failed: "Failed to send test email. Please try again.",
	forbidden: "You are not allowed to perform this action.",
	not_configured: "Email service is not configured. Check RESEND_API_KEY.",
};

export function SendTestEmailButton({ email }: SendTestEmailButtonProps) {
	const [state, formAction, isPending] = useActionState<
		SendTestEmailActionState,
		FormData
	>(sendTestEmailAction, initialState);
	const { status, timestamp } = state;

	useEffect(() => {
		if (status === "idle" || timestamp === undefined) {
			return;
		}

		if (status === "success") {
			toast({ type: "success", description: `Test email sent to ${email}` });
			return;
		}

		const errorMessage = STATUS_TOAST_CONFIG[status];
		if (errorMessage) {
			toast({ type: "error", description: errorMessage });
		}
	}, [email, status, timestamp]);

	const handleClick = (e: React.MouseEvent) => {
		e.stopPropagation();
		const formData = new FormData();
		formData.set("email", email);
		formAction(formData);
	};

	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (e.key === "Enter" || e.key === " ") {
			e.stopPropagation();
		}
	};

	const iconTitle = `Send test email to ${email}`;

	return (
		<Button
			aria-label={iconTitle}
			disabled={isPending}
			onClick={handleClick}
			onKeyDown={handleKeyDown}
			size="sm"
			title={iconTitle}
			type="button"
			variant="ghost"
		>
			{isPending ? (
				<Loader2 aria-hidden={true} className="h-4 w-4 animate-spin" />
			) : (
				<Mail aria-hidden={true} className="h-4 w-4" />
			)}
		</Button>
	);
}
