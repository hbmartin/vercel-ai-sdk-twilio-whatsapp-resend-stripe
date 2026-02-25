"use client";

import { Trash2 } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import {
	deleteTemplate,
	getTemplate,
	submitTemplateApproval,
} from "@/app/admin/actions";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	type ContentSid,
	isTemplateCategory,
	type Template,
	type TemplateApprovalStatus,
	type TemplateCategory,
} from "@/modules/whatsapp/domain";
import { useAdminContext } from "../admin-context";

interface TemplateDetailDialogProps {
	open: boolean;
	onClose: () => void;
	templateSid: ContentSid;
	onTemplateUpdated: () => void;
}

const STATUS_BADGE_VARIANTS: Record<
	TemplateApprovalStatus,
	"default" | "secondary" | "destructive" | "outline"
> = {
	draft: "secondary",
	pending: "outline",
	approved: "default",
	rejected: "destructive",
	paused: "outline",
	disabled: "destructive",
};

interface DialogContentState {
	isLoading: boolean;
	error: string | undefined;
	template: Template | undefined;
}

function renderDialogContent({
	state,
	canWriteTemplates,
	isPending,
	approvalCategory,
	setApprovalCategory,
	handleSubmitApproval,
}: {
	state: DialogContentState;
	canWriteTemplates: boolean;
	isPending: boolean;
	approvalCategory: TemplateCategory;
	setApprovalCategory: (v: TemplateCategory) => void;
	handleSubmitApproval: () => void;
}) {
	const { isLoading, error, template } = state;

	if (isLoading) {
		return (
			<div className="py-8 text-center text-muted-foreground">
				Loading template details...
			</div>
		);
	}

	if (error) {
		return (
			<div className="rounded-md bg-destructive/10 p-4 text-destructive">
				{error}
			</div>
		);
	}

	if (!template) {
		return null;
	}

	const canSubmitApproval = template.approvalStatus === "draft";

	return (
		<div className="space-y-6 py-4">
			{/* Template Info */}
			<div className="space-y-3">
				<div className="grid grid-cols-2 gap-4 text-sm">
					<div>
						<span className="text-muted-foreground">SID:</span>{" "}
						<code className="rounded bg-muted px-1">{template.sid}</code>
					</div>
					<div>
						<span className="text-muted-foreground">Language:</span>{" "}
						{template.language}
					</div>
					<div>
						<span className="text-muted-foreground">Type:</span>{" "}
						{template.contentType}
					</div>
					<div>
						<span className="text-muted-foreground">Category:</span>{" "}
						{template.category ?? "—"}
					</div>
				</div>

				<div>
					<span className="text-muted-foreground text-sm">Body:</span>
					<pre className="mt-1 whitespace-pre-wrap rounded-md bg-muted p-3 font-mono text-sm">
						{template.body}
					</pre>
				</div>

				{template.variables.length > 0 && (
					<div>
						<span className="text-muted-foreground text-sm">Variables:</span>
						<div className="mt-1 flex gap-2">
							{template.variables.map((v) => (
								<Badge key={v.index} variant="outline">
									{`{{${v.index}}}`}
									{v.exampleValue && ` = ${v.exampleValue}`}
								</Badge>
							))}
						</div>
					</div>
				)}

				{template.buttons && template.buttons.length > 0 && (
					<div>
						<span className="text-muted-foreground text-sm">Buttons:</span>
						<div className="mt-1 flex flex-wrap gap-2">
							{template.buttons.map((btn) => (
								<Badge key={`${btn.type}-${btn.text}`} variant="secondary">
									{btn.type}: {btn.text}
									{btn.url && ` → ${btn.url}`}
									{btn.phoneNumber && ` → ${btn.phoneNumber}`}
								</Badge>
							))}
						</div>
					</div>
				)}

				{template.listPickerButton && (
					<div>
						<span className="text-muted-foreground text-sm">
							List Picker Button:
						</span>
						<Badge className="ml-2" variant="secondary">
							{template.listPickerButton}
						</Badge>
					</div>
				)}

				{template.listItems && template.listItems.length > 0 && (
					<div>
						<span className="text-muted-foreground text-sm">List Items:</span>
						<div className="mt-1 space-y-2">
							{template.listItems.map((item) => (
								<div
									className="rounded-md border bg-muted/50 p-2 text-sm"
									key={item.id}
								>
									<div className="font-medium">{item.item}</div>
									{item.description && (
										<div className="text-muted-foreground text-xs">
											{item.description}
										</div>
									)}
									<div className="text-muted-foreground text-xs">
										ID: {item.id}
									</div>
								</div>
							))}
						</div>
					</div>
				)}

				{template.rejectionReason && (
					<div className="rounded-md bg-destructive/10 p-3">
						<span className="font-medium text-destructive text-sm">
							Rejection Reason:
						</span>
						<p className="mt-1 text-destructive text-sm">
							{template.rejectionReason}
						</p>
					</div>
				)}
			</div>

			{/* Submit for Approval */}
			{canSubmitApproval && canWriteTemplates && (
				<div className="space-y-3 rounded-md border p-4">
					<h3 className="font-medium">Submit for Approval</h3>
					<div className="flex items-end gap-3">
						<div className="flex-1 space-y-2">
							<Label htmlFor="approval-category">Category</Label>
							<Select
								onValueChange={(v) => {
									if (isTemplateCategory(v)) {
										setApprovalCategory(v);
									}
								}}
								value={approvalCategory}
							>
								<SelectTrigger id="approval-category">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="UTILITY">Utility</SelectItem>
									<SelectItem value="MARKETING">Marketing</SelectItem>
								</SelectContent>
							</Select>
						</div>
						<Button
							disabled={isPending}
							onClick={handleSubmitApproval}
							type="button"
						>
							Submit for Approval
						</Button>
					</div>
				</div>
			)}
		</div>
	);
}

export function TemplateDetailDialog({
	open,
	onClose,
	templateSid,
	onTemplateUpdated,
}: TemplateDetailDialogProps) {
	const { canWriteTemplates } = useAdminContext();
	const [contentState, setContentState] = useState<DialogContentState>({
		isLoading: true,
		error: undefined,
		template: undefined,
	});
	const [isPending, startTransition] = useTransition();
	const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

	// Submit approval state
	const [approvalCategory, setApprovalCategory] =
		useState<TemplateCategory>("UTILITY");

	useEffect(() => {
		if (!open) {
			return;
		}

		setContentState({ isLoading: true, error: undefined, template: undefined });

		const loadTemplate = async () => {
			const result = await getTemplate(templateSid);
			if (result.success) {
				setContentState({
					isLoading: false,
					error: undefined,
					template: result.template,
				});
				if (result.template.category) {
					setApprovalCategory(result.template.category);
				}
			} else {
				setContentState((prev) => ({
					...prev,
					isLoading: false,
					error: result.error,
				}));
			}
		};

		loadTemplate().catch((err: unknown) => {
			setContentState((prev) => ({
				...prev,
				isLoading: false,
				error: err instanceof Error ? err.message : "Failed to load template",
			}));
		});
	}, [open, templateSid]);

	const handleDeleteConfirmed = () => {
		if (isPending) {
			return;
		}
		const { template } = contentState;
		if (!template) {
			return;
		}
		setShowDeleteConfirm(false);

		startTransition(async () => {
			const result = await deleteTemplate(template.sid);
			if (result.success) {
				onTemplateUpdated();
				onClose();
			} else {
				setContentState((prev) => ({ ...prev, error: result.error }));
			}
		});
	};

	const handleSubmitApproval = () => {
		const { template } = contentState;
		if (!template) {
			return;
		}

		startTransition(async () => {
			const result = await submitTemplateApproval(
				template.sid,
				approvalCategory,
			);
			if (result.success) {
				setContentState((prev) => ({
					...prev,
					template: result.template,
				}));
				onTemplateUpdated();
			} else {
				setContentState((prev) => ({ ...prev, error: result.error }));
			}
		});
	};

	const canDelete =
		contentState.template?.approvalStatus === "draft" ||
		contentState.template?.approvalStatus === "rejected";

	return (
		<>
			<Dialog
				onOpenChange={(isOpen) => {
					if (!isOpen) {
						setShowDeleteConfirm(false);
						onClose();
					}
				}}
				open={open}
			>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
					<DialogHeader>
						<DialogTitle>
							{contentState.isLoading
								? "Loading..."
								: (contentState.template?.friendlyName ?? "Template")}
						</DialogTitle>
						<DialogDescription>
							{contentState.template && (
								<Badge
									className="mt-1"
									variant={
										STATUS_BADGE_VARIANTS[contentState.template.approvalStatus]
									}
								>
									{contentState.template.approvalStatus.toUpperCase()}
								</Badge>
							)}
						</DialogDescription>
					</DialogHeader>

					{renderDialogContent({
						state: contentState,
						canWriteTemplates,
						isPending,
						approvalCategory,
						setApprovalCategory,
						handleSubmitApproval,
					})}

					<DialogFooter className="gap-2">
						{canDelete && canWriteTemplates && (
							<Button
								disabled={isPending}
								onClick={() => setShowDeleteConfirm(true)}
								type="button"
								variant="destructive"
							>
								<Trash2 className="mr-2 h-4 w-4" />
								Delete
							</Button>
						)}
						<Button onClick={onClose} type="button" variant="outline">
							Close
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<AlertDialog onOpenChange={setShowDeleteConfirm} open={showDeleteConfirm}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Delete Template?</AlertDialogTitle>
						<AlertDialogDescription>
							This will permanently delete the template. This action cannot be
							undone.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel type="button">Cancel</AlertDialogCancel>
						<AlertDialogAction
							className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
							disabled={isPending}
							onClick={handleDeleteConfirmed}
							type="button"
						>
							Delete Template
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
