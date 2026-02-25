"use client";

import { useState, useTransition } from "react";
import { createTemplate } from "@/app/admin/actions";
import { TemplateBodyTextarea } from "@/components/admin/templates/template-body-textarea";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { useTemplateBodyValidation } from "@/hooks/use-template-body-validation";
import {
	type CreateTemplateInput,
	isTemplateCategory,
	type TemplateCategory,
	type ValidationIssue,
} from "@/modules/whatsapp/domain";

interface CreateTemplateDialogProps {
	open: boolean;
	onClose: () => void;
	onTemplateCreated: () => void;
}

export function CreateTemplateDialog({
	open,
	onClose,
	onTemplateCreated,
}: CreateTemplateDialogProps) {
	const [isPending, startTransition] = useTransition();
	const [error, setError] = useState<string | null>(null);
	const [serverWarnings, setServerWarnings] = useState<ValidationIssue[]>([]);
	const [acknowledgeWarnings, setAcknowledgeWarnings] = useState(false);

	const [friendlyName, setFriendlyName] = useState("");
	const [language, setLanguage] = useState("en");
	const [category, setCategory] = useState<TemplateCategory>("UTILITY");

	const {
		body,
		setBody,
		namedVariables,
		numericBody,
		errors: bodyErrors,
		warnings: bodyWarnings,
		isValid: isBodyValid,
	} = useTemplateBodyValidation();

	const sanitizedName = friendlyName
		.replace(/[^a-zA-Z0-9_]/g, "_")
		.replace(/_+/g, "_")
		.replace(/^_|_$/g, "")
		.toLowerCase();

	const resetForm = () => {
		setFriendlyName("");
		setLanguage("en");
		setBody("");
		setCategory("UTILITY");
		setError(null);
		setServerWarnings([]);
		setAcknowledgeWarnings(false);
	};

	const handleClose = () => {
		resetForm();
		onClose();
	};

	const handleSubmit = () => {
		setError(null);
		setServerWarnings([]);

		// Use numeric body for Twilio API
		const input: CreateTemplateInput = {
			type: "text",
			friendlyName: sanitizedName,
			language,
			body: numericBody,
			category,
		};

		startTransition(async () => {
			const result = await createTemplate(input, { acknowledgeWarnings });

			if (result.success) {
				if (result.warnings.length > 0 && !acknowledgeWarnings) {
					setServerWarnings(result.warnings);
					return;
				}
				resetForm();
				onTemplateCreated();
				onClose();
			} else {
				setError(result.error);
			}
		});
	};

	return (
		<Dialog onOpenChange={(isOpen) => !isOpen && handleClose()} open={open}>
			<DialogContent className="sm:max-w-[500px]">
				<DialogHeader>
					<DialogTitle>Create Text Template</DialogTitle>
					<DialogDescription>
						Create a new WhatsApp message template. Use named variables like{" "}
						{"{{customer_name}}"} - they will be converted to numeric format for
						Twilio.
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-4 py-4">
					<div className="space-y-2">
						<Label htmlFor="name">Template Name</Label>
						<Input
							id="name"
							onChange={(e) => setFriendlyName(e.target.value)}
							placeholder="order_confirmation"
							value={friendlyName}
						/>
						<p className="text-muted-foreground text-xs">
							{sanitizedName ? (
								<>
									Will be saved as:{" "}
									<span className="font-mono">{sanitizedName}</span>
								</>
							) : (
								"Lowercase letters, numbers, and underscores only"
							)}
						</p>
					</div>

					<div className="grid grid-cols-2 gap-4">
						<div className="space-y-2">
							<Label htmlFor="language">Language</Label>
							<Select onValueChange={setLanguage} value={language}>
								<SelectTrigger id="language">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="en">English</SelectItem>
									<SelectItem value="es">Spanish</SelectItem>
									<SelectItem value="pt">Portuguese</SelectItem>
									<SelectItem value="fr">French</SelectItem>
									<SelectItem value="de">German</SelectItem>
								</SelectContent>
							</Select>
						</div>

						<div className="space-y-2">
							<Label htmlFor="category">Category</Label>
							<Select
								onValueChange={(v) => {
									if (isTemplateCategory(v)) {
										setCategory(v);
									}
								}}
								value={category}
							>
								<SelectTrigger id="category">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="UTILITY">Utility</SelectItem>
									<SelectItem value="MARKETING">Marketing</SelectItem>
								</SelectContent>
							</Select>
						</div>
					</div>

					<div className="space-y-2">
						<Label htmlFor="body">Message Body</Label>
						<TemplateBodyTextarea
							className="min-h-[120px]"
							errors={bodyErrors}
							id="body"
							namedVariables={namedVariables}
							onChange={setBody}
							value={body}
							warnings={bodyWarnings}
						/>
						<p className="text-muted-foreground text-xs">
							Max 1024 characters. Use descriptive variable names (10+ chars
							recommended).
						</p>
					</div>

					{error && (
						<div className="rounded-md bg-destructive/10 p-3 text-destructive text-sm">
							{error}
						</div>
					)}

					{serverWarnings.length > 0 && (
						<div className="space-y-2">
							<div className="rounded-md bg-yellow-500/10 p-3 text-sm">
								<p className="font-medium text-yellow-700">Server Warnings:</p>
								<ul className="mt-1 list-inside list-disc text-yellow-600">
									{serverWarnings.map((w) => (
										<li key={w.code}>{w.message}</li>
									))}
								</ul>
							</div>
							<div className="flex items-center gap-2">
								<Checkbox
									checked={acknowledgeWarnings}
									id="acknowledge-warnings"
									onCheckedChange={(checked) =>
										setAcknowledgeWarnings(checked === true)
									}
								/>
								<label className="text-sm" htmlFor="acknowledge-warnings">
									I acknowledge these warnings and want to proceed
								</label>
							</div>
						</div>
					)}
				</div>

				<DialogFooter>
					<Button onClick={handleClose} type="button" variant="outline">
						Cancel
					</Button>
					<Button
						disabled={isPending || !sanitizedName || !isBodyValid}
						onClick={handleSubmit}
						type="button"
					>
						{isPending ? "Creating..." : "Create Template"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
