"use client";

import { ChevronDown, Send } from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";
import {
	getTemplate,
	listApprovedTemplates,
} from "@/app/admin/actions/templates";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { NormalizedEmail } from "@/modules/kernel";
import type { E164PhoneNumber } from "@/modules/kernel/domain";
import type { Template, TemplateSummary } from "@/modules/whatsapp/domain";
import { SendTemplateDialog } from "../templates/send-template-dialog";

interface TemplateSendDropdownProps {
	userPhone: E164PhoneNumber;
	userEmail?: NormalizedEmail;
	onSuccess?: () => void;
}

export function TemplateSendDropdown({
	userPhone,
	userEmail,
	onSuccess,
}: TemplateSendDropdownProps) {
	const [templates, setTemplates] = useState<TemplateSummary[]>([]);
	const [isLoading, startLoading] = useTransition();
	const [error, setError] = useState<string | null>(null);
	const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(
		null,
	);
	const [isDialogOpen, setIsDialogOpen] = useState(false);

	const loadTemplates = useCallback(() => {
		startLoading(async () => {
			setError(null);
			const result = await listApprovedTemplates();
			if (result.success) {
				setTemplates(result.templates);
			} else {
				setError(result.error);
			}
		});
	}, []);

	useEffect(() => {
		loadTemplates();
	}, [loadTemplates]);

	const selectTemplate = (templateSummary: TemplateSummary) => {
		startLoading(async () => {
			setError(null);
			const result = await getTemplate(templateSummary.sid);
			if (result.success) {
				setSelectedTemplate(result.template);
				setIsDialogOpen(true);
			} else {
				setError(result.error);
			}
		});
	};

	const closeDialog = () => {
		setIsDialogOpen(false);
		setSelectedTemplate(null);
	};

	const notifySuccess = () => {
		onSuccess?.();
	};

	if (error) {
		return (
			<Button onClick={loadTemplates} size="sm" type="button" variant="outline">
				<Send className="mr-2 h-4 w-4" />
				Error loading templates
			</Button>
		);
	}

	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						disabled={isLoading}
						size="sm"
						type="button"
						variant="outline"
					>
						<Send className="mr-2 h-4 w-4" />
						{isLoading ? "Loading..." : "Send Template"}
						<ChevronDown className="ml-2 h-4 w-4" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="end"
					className="max-h-[300px] overflow-y-auto"
				>
					{templates.length === 0 ? (
						<DropdownMenuItem disabled>No approved templates</DropdownMenuItem>
					) : (
						templates.map((template) => (
							<DropdownMenuItem
								key={template.sid}
								onClick={() => selectTemplate(template)}
							>
								<div className="flex flex-col">
									<span className="font-medium">{template.friendlyName}</span>
									<span className="text-muted-foreground text-xs">
										{template.language} • {template.variableCount} variable
										{template.variableCount !== 1 ? "s" : ""}
									</span>
								</div>
							</DropdownMenuItem>
						))
					)}
				</DropdownMenuContent>
			</DropdownMenu>

			{selectedTemplate && (
				<SendTemplateDialog
					onClose={closeDialog}
					onSuccess={notifySuccess}
					open={isDialogOpen}
					recipientEmail={userEmail ?? userPhone}
					recipientPhone={userPhone}
					template={selectedTemplate}
				/>
			)}
		</>
	);
}
