"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
	getTemplate,
	listUsersForTemplateSend,
	sendBulkTemplateMessages,
	type UserForTemplateSend,
} from "@/app/admin/actions/templates";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import type { UserId } from "@/modules/users";
import {
	type Template,
	type TemplateSummary,
	toWhatsAppNumber,
} from "@/modules/whatsapp/domain";
import {
	areAllVariablesFilled,
	TemplateBadges,
	TemplateErrorAlert,
} from "./template-dialog-shared";
import { TemplateMessagePreview } from "./template-message-preview";
import { TemplateVariableForm } from "./template-variable-form";
import { UserSelectionTable } from "./user-selection-table";

interface BulkSendDialogProps {
	open: boolean;
	onClose: () => void;
	templateSummary: TemplateSummary;
	onSuccess?: () => void;
}

interface BulkSendContentProps {
	template: Template;
	users: UserForTemplateSend[];
	selectedUserIds: Set<UserId>;
	setSelectedUserIds: (ids: Set<UserId>) => void;
	variableValues: Record<number, string>;
	setVariableValues: (values: Record<number, string>) => void;
	isSending: boolean;
	sendResults: { sent: number; failed: number } | null;
	error: string | null;
}

function BulkSendContent({
	template,
	users,
	selectedUserIds,
	setSelectedUserIds,
	variableValues,
	setVariableValues,
	isSending,
	sendResults,
	error,
}: BulkSendContentProps) {
	return (
		<div className="space-y-6 py-4">
			<TemplateBadges
				contentType={template.contentType}
				language={template.language}
			/>

			<div>
				<h3 className="mb-2 font-medium text-sm">Select Recipients</h3>
				<UserSelectionTable
					disabled={isSending}
					onSelectionChange={setSelectedUserIds}
					selectedIds={selectedUserIds}
					users={users}
				/>
			</div>

			<TemplateVariableForm
				disabled={isSending}
				onChange={setVariableValues}
				values={variableValues}
				variables={template.variables}
			/>

			<TemplateMessagePreview
				body={template.body}
				variableValues={variableValues}
			/>

			{isSending && (
				<div className="rounded-md bg-blue-50 p-3 text-blue-700 text-sm">
					Sending...
				</div>
			)}

			{sendResults && (
				<div className="rounded-md bg-muted p-3 text-sm">
					<span className="font-medium">Results:</span> {sendResults.sent} sent
					{sendResults.failed > 0 && (
						<span className="text-destructive">
							, {sendResults.failed} failed
						</span>
					)}
				</div>
			)}

			{error && <TemplateErrorAlert error={error} />}
		</div>
	);
}

export function BulkSendDialog({
	open,
	onClose,
	templateSummary,
	onSuccess,
}: BulkSendDialogProps) {
	const [template, setTemplate] = useState<Template | null>(null);
	const [users, setUsers] = useState<UserForTemplateSend[]>([]);
	const [selectedUserIds, setSelectedUserIds] = useState<Set<UserId>>(
		new Set(),
	);
	const [variableValues, setVariableValues] = useState<Record<number, string>>(
		{},
	);
	const [error, setError] = useState<string | null>(null);
	const [isLoadingData, startLoadingData] = useTransition();
	const [isSending, startSending] = useTransition();
	const [sendResults, setSendResults] = useState<{
		sent: number;
		failed: number;
	} | null>(null);

	const isMountedRef = useRef(true);

	useEffect(() => {
		isMountedRef.current = true;

		if (!open) {
			return;
		}

		setTemplate(null);
		setUsers([]);
		setSelectedUserIds(new Set());
		setVariableValues({});
		setError(null);
		setSendResults(null);

		startLoadingData(async () => {
			const [templateResult, usersResult] = await Promise.all([
				getTemplate(templateSummary.sid),
				listUsersForTemplateSend(),
			]);

			if (!isMountedRef.current) {
				return;
			}

			if (templateResult.success) {
				setTemplate(templateResult.template);
			} else {
				setError(templateResult.error);
				return;
			}

			if (usersResult.success) {
				setUsers(usersResult.users);
			} else {
				setError(usersResult.error);
			}
		});

		return () => {
			isMountedRef.current = false;
		};
	}, [open, templateSummary.sid]);

	const handleSend = () => {
		if (!template) {
			return;
		}

		if (selectedUserIds.size === 0) {
			setError("Please select at least one recipient.");
			return;
		}

		if (!areAllVariablesFilled(template, variableValues)) {
			setError("Please fill in all variables before sending.");
			return;
		}

		setError(null);

		const selectedUsers = users.filter((u) => selectedUserIds.has(u.id));
		const recipients = selectedUsers.map((u) => ({
			phone: toWhatsAppNumber(u.phone),
			id: u.id,
			...(template.variables.length > 0 ? { variables: variableValues } : {}),
		}));

		startSending(async () => {
			const result = await sendBulkTemplateMessages({
				contentSid: template.sid,
				recipients,
			});

			if (result.success) {
				setSendResults({ sent: result.sent, failed: result.failed });
				if (result.sent > 0) {
					onSuccess?.();
				}
			} else {
				setError(result.error);
			}
		});
	};

	const handleClose = () => {
		if (!isSending) {
			onClose();
		}
	};

	const canSend =
		template &&
		selectedUserIds.size > 0 &&
		areAllVariablesFilled(template, variableValues);

	const isLoading = isLoadingData || isSending;

	return (
		<Dialog onOpenChange={(isOpen) => !isOpen && handleClose()} open={open}>
			<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[700px]">
				<DialogHeader>
					<DialogTitle>Send Template to Multiple Users</DialogTitle>
					<DialogDescription>
						Send "{templateSummary.friendlyName}" to selected users
					</DialogDescription>
				</DialogHeader>

				{isLoadingData && !template && (
					<div className="py-8 text-center text-muted-foreground">
						Loading template and users...
					</div>
				)}
				{template && (
					<BulkSendContent
						error={error}
						isSending={isSending}
						selectedUserIds={selectedUserIds}
						sendResults={sendResults}
						setSelectedUserIds={setSelectedUserIds}
						setVariableValues={setVariableValues}
						template={template}
						users={users}
						variableValues={variableValues}
					/>
				)}

				<DialogFooter>
					<Button
						disabled={isLoading}
						onClick={handleClose}
						type="button"
						variant="outline"
					>
						{sendResults ? "Done" : "Cancel"}
					</Button>
					{!sendResults && (
						<Button
							disabled={isLoading || !canSend}
							onClick={handleSend}
							type="button"
						>
							{isSending
								? "Sending..."
								: `Send to ${selectedUserIds.size} user${selectedUserIds.size !== 1 ? "s" : ""}`}
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
