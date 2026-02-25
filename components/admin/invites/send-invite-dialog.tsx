"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { MAX_TRIAL_DAYS } from "@/app/admin/actions/invites/parse-create-invite-params";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ExternalUserAuthorityUser } from "@/modules/external-users";

export interface SendInviteDialogConfirmParams {
	trialDaysOverride: number | undefined;
}

interface SendInviteDialogProps {
	externalUser: ExternalUserAuthorityUser | undefined;
	defaultTrialDays: number;
	open: boolean;
	isSubmitting: boolean;
	formatPhone: (phone: ExternalUserAuthorityUser["phone"]) => string;
	onConfirm: (params: SendInviteDialogConfirmParams) => Promise<void> | void;
	onClose: () => void;
}

function parseTrialDays(value: string):
	| {
			outcome: "valid";
			value: number;
	  }
	| {
			outcome: "invalid";
			message: string;
	  } {
	if (value.trim().length === 0) {
		return {
			outcome: "invalid",
			message: "Trial days is required.",
		};
	}
	const parsed = Number(value);
	if (!Number.isInteger(parsed) || parsed < 0 || parsed >= MAX_TRIAL_DAYS) {
		return {
			outcome: "invalid",
			message: `Trial days must be a number less than ${MAX_TRIAL_DAYS}.`,
		};
	}
	return {
		outcome: "valid",
		value: parsed,
	};
}

export function SendInviteDialog({
	externalUser,
	defaultTrialDays,
	open,
	isSubmitting,
	formatPhone,
	onConfirm,
	onClose,
}: SendInviteDialogProps) {
	const [trialDaysInput, setTrialDaysInput] = useState(
		String(defaultTrialDays),
	);
	const [validationMessage, setValidationMessage] = useState<string | null>(
		null,
	);

	useEffect(() => {
		if (!open) {
			return;
		}
		setTrialDaysInput(String(defaultTrialDays));
		setValidationMessage(null);
	}, [defaultTrialDays, open]);

	const parsedTrialDays = useMemo(
		() => parseTrialDays(trialDaysInput),
		[trialDaysInput],
	);
	const currentValidationMessage =
		validationMessage ??
		(parsedTrialDays.outcome === "invalid" ? parsedTrialDays.message : null);
	const shouldShowDefaultHint =
		parsedTrialDays.outcome === "valid" &&
		parsedTrialDays.value !== defaultTrialDays;

	const handleConfirm = async () => {
		if (!externalUser) {
			return;
		}
		const parsed = parseTrialDays(trialDaysInput);
		if (parsed.outcome === "invalid") {
			setValidationMessage(parsed.message);
			return;
		}

		setValidationMessage(null);
		await onConfirm({
			trialDaysOverride:
				parsed.value === defaultTrialDays ? undefined : parsed.value,
		});
	};

	const handleClose = () => {
		if (isSubmitting) {
			return;
		}
		onClose();
	};

	return (
		<Dialog onOpenChange={(isOpen) => !isOpen && handleClose()} open={open}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>Send Invite</DialogTitle>
					<DialogDescription>
						Review the recipient and confirm trial days before sending.
					</DialogDescription>
				</DialogHeader>

				{externalUser && (
					<div className="space-y-4">
						<div className="space-y-2 text-sm">
							<div>
								<span className="font-medium">Name:</span> {externalUser.name}
							</div>
							<div>
								<span className="font-medium">Email:</span> {externalUser.email}
							</div>
							<div>
								<span className="font-medium">Phone:</span>{" "}
								{formatPhone(externalUser.phone)}
							</div>
						</div>

						<div className="space-y-2">
							<Label htmlFor="send-invite-trial-days">Trial Days</Label>
							<Input
								id="send-invite-trial-days"
								min={0}
								onChange={(event) => {
									setTrialDaysInput(event.target.value);
									if (validationMessage) {
										setValidationMessage(null);
									}
								}}
								step={1}
								type="number"
								value={trialDaysInput}
							/>
							{currentValidationMessage && (
								<p className="text-destructive text-sm">
									{currentValidationMessage}
								</p>
							)}
							{shouldShowDefaultHint && (
								<p className="text-muted-foreground text-sm">
									Default is {defaultTrialDays} days.
								</p>
							)}
						</div>
					</div>
				)}

				<DialogFooter>
					<Button
						disabled={isSubmitting}
						onClick={handleClose}
						type="button"
						variant="outline"
					>
						Cancel
					</Button>
					<Button
						disabled={
							isSubmitting ||
							parsedTrialDays.outcome === "invalid" ||
							externalUser === undefined
						}
						onClick={handleConfirm}
						type="button"
					>
						{isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
						Send Invite
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
