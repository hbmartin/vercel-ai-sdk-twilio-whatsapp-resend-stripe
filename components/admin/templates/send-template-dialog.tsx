"use client";

import { useState, useTransition } from "react";
import { sendTemplateMessage } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import type { E164PhoneNumber } from "@/modules/kernel/domain";
import { type Template, toWhatsAppNumber } from "@/modules/whatsapp/domain";
import {
	areAllVariablesFilled,
	TemplateBadges,
	TemplateErrorAlert,
} from "./template-dialog-shared";
import { TemplateMessagePreview } from "./template-message-preview";
import { TemplateVariableForm } from "./template-variable-form";

export interface SendTemplateDialogProps {
	open: boolean;
	onClose: () => void;
	template: Template;
	recipientPhone: E164PhoneNumber;
	recipientEmail?: string;
	onSuccess?: () => void;
}

export function SendTemplateDialog({
	open,
	onClose,
	template,
	recipientPhone,
	recipientEmail,
	onSuccess,
}: SendTemplateDialogProps) {
	const [variableValues, setVariableValues] = useState<Record<number, string>>(
		{},
	);
	const [error, setError] = useState<string | null>(null);
	const [isPending, startTransition] = useTransition();

	const sendTemplate = () => {
		if (!areAllVariablesFilled(template, variableValues)) {
			setError("Please fill in all variables before sending.");
			return;
		}

		setError(null);
		startTransition(async () => {
			try {
				const result = await sendTemplateMessage({
					contentSid: template.sid,
					to: toWhatsAppNumber(recipientPhone),
					...(template.variables.length > 0
						? { variables: variableValues }
						: {}),
				});

				if (result.success) {
					setVariableValues({});
					onSuccess?.();
					onClose();
				} else {
					setError(result.error);
				}
			} catch (error) {
				setError(error instanceof Error ? error.message : String(error));
			}
		});
	};

	const closeDialog = () => {
		if (!isPending) {
			setVariableValues({});
			setError(null);
			onClose();
		}
	};

	const canSend = areAllVariablesFilled(template, variableValues);

	return (
		<Dialog onOpenChange={(isOpen) => !isOpen && closeDialog()} open={open}>
			<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[500px]">
				<DialogHeader>
					<DialogTitle>Send Template</DialogTitle>
					<DialogDescription>
						Send "{template.friendlyName}" to {recipientEmail ?? recipientPhone}
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-4 py-4">
					<TemplateBadges
						contentType={template.contentType}
						language={template.language}
					/>

					<TemplateVariableForm
						disabled={isPending}
						onChange={setVariableValues}
						values={variableValues}
						variables={template.variables}
					/>

					<TemplateMessagePreview
						body={template.body}
						variableValues={variableValues}
					/>

					{error && <TemplateErrorAlert error={error} />}
				</div>

				<DialogFooter>
					<Button
						disabled={isPending}
						onClick={closeDialog}
						type="button"
						variant="outline"
					>
						Cancel
					</Button>
					<Button
						disabled={isPending || !canSend}
						onClick={sendTemplate}
						type="button"
					>
						{isPending ? "Sending..." : "Send Message"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
