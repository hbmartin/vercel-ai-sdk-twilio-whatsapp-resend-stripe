"use client";

import { Plus, RefreshCw, Send } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { listTemplates, syncTemplates } from "@/app/admin/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatRelativeTime } from "@/modules/kernel/time/format-relative-time";
import type {
	TemplateApprovalStatus,
	TemplateContentType,
	TemplateSummary,
} from "@/modules/whatsapp/domain";
import { useAdminContext } from "../admin-context";
import { BulkSendDialog } from "./bulk-send-dialog";
import { CreateTemplateDialog } from "./create-template-dialog";
import { TemplateDetailDialog } from "./template-detail-dialog";

interface TemplatesPageProps {
	initialTemplates: TemplateSummary[];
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

const STATUS_LABELS: Record<TemplateApprovalStatus, string> = {
	draft: "Draft",
	pending: "Pending",
	approved: "Approved",
	rejected: "Rejected",
	paused: "Paused",
	disabled: "Disabled",
};

const CONTENT_TYPE_LABELS: Record<TemplateContentType, string> = {
	"twilio/text": "Text",
	"twilio/call-to-action": "Call to Action",
	"twilio/quick-reply": "Quick Reply",
	"twilio/list-picker": "List Picker",
	"twilio/card": "Card",
	"twilio/carousel": "Carousel",
	"whatsapp/card": "WhatsApp Card",
	"whatsapp/flows": "WhatsApp Flow",
	"twilio/catalog": "Catalog",
};

export function TemplatesPage({ initialTemplates }: TemplatesPageProps) {
	const { canWriteTemplates } = useAdminContext();
	const [templates, setTemplates] = useState(initialTemplates);
	const [isSyncing, startSync] = useTransition();
	const [isRefreshing, setIsRefreshing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [selectedTemplate, setSelectedTemplate] =
		useState<TemplateSummary | null>(null);
	const [bulkSendTemplate, setBulkSendTemplate] =
		useState<TemplateSummary | null>(null);
	const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
	const [refreshCounter, setRefreshCounter] = useState(0);

	useEffect(() => {
		if (refreshCounter === 0) {
			return;
		}

		let cancelled = false;
		setError(null);
		setIsRefreshing(true);

		listTemplates()
			.then((result) => {
				if (cancelled) {
					return;
				}
				if (result.success) {
					setTemplates(result.templates);
				} else {
					setError(result.error);
				}
			})
			.catch((err: unknown) => {
				if (cancelled) {
					return;
				}
				setError(
					err instanceof Error ? err.message : "Failed to load templates",
				);
			})
			.finally(() => {
				if (!cancelled) {
					setIsRefreshing(false);
				}
			});

		return () => {
			cancelled = true;
		};
	}, [refreshCounter]);

	const handleSync = () => {
		setError(null);
		startSync(async () => {
			const result = await syncTemplates();
			if (result.success) {
				setTemplates(result.templates);
			} else {
				setError(result.error);
			}
		});
	};

	const handleTemplateCreated = () => {
		setRefreshCounter((c) => c + 1);
	};

	const handleTemplateUpdated = () => {
		setRefreshCounter((c) => c + 1);
	};

	return (
		<div className="space-y-4">
			<div className="flex items-center justify-between">
				<div className="flex items-center gap-2">
					<h1 className="font-semibold text-xl">WhatsApp Templates</h1>
					{error && <span className="text-destructive text-sm">{error}</span>}
				</div>
				<div className="flex items-center gap-2">
					<Button
						disabled={isSyncing}
						onClick={handleSync}
						size="sm"
						type="button"
						variant="outline"
					>
						<RefreshCw
							className={`mr-2 h-4 w-4 ${isSyncing ? "animate-spin" : ""}`}
						/>
						{isSyncing ? "Syncing..." : "Sync from Twilio"}
					</Button>
					{canWriteTemplates && (
						<Button
							onClick={() => setIsCreateDialogOpen(true)}
							size="sm"
							type="button"
						>
							<Plus className="mr-2 h-4 w-4" />
							New Template
						</Button>
					)}
				</div>
			</div>

			{templates.length === 0 ? (
				<div className="rounded-md border p-8 text-center text-muted-foreground">
					No templates found. Create a new template or sync from Twilio.
				</div>
			) : (
				<Table className={cn(isRefreshing && "pointer-events-none opacity-50")}>
					<TableHeader>
						<TableRow>
							<TableHead>Name</TableHead>
							<TableHead>Type</TableHead>
							<TableHead>Language</TableHead>
							<TableHead>Status</TableHead>
							<TableHead>Category</TableHead>
							<TableHead>Variables</TableHead>
							<TableHead>Updated</TableHead>
							{canWriteTemplates && <TableHead>Actions</TableHead>}
						</TableRow>
					</TableHeader>
					<TableBody>
						{templates.map((template) => (
							<TableRow
								className="cursor-pointer hover:bg-muted/50"
								key={template.sid}
								onClick={() => setSelectedTemplate(template)}
							>
								<TableCell className="font-medium">
									{template.friendlyName}
								</TableCell>
								<TableCell>
									{CONTENT_TYPE_LABELS[template.contentType]}
								</TableCell>
								<TableCell>{template.language}</TableCell>
								<TableCell>
									<Badge
										variant={STATUS_BADGE_VARIANTS[template.approvalStatus]}
									>
										{STATUS_LABELS[template.approvalStatus]}
									</Badge>
								</TableCell>
								<TableCell>{template.category ?? "—"}</TableCell>
								<TableCell>{template.variableCount}</TableCell>
								<TableCell>
									{formatRelativeTime(template.dateUpdated)}
								</TableCell>
								{canWriteTemplates && (
									<TableCell>
										{template.approvalStatus === "approved" && (
											<Button
												onClick={(e) => {
													e.stopPropagation();
													setBulkSendTemplate(template);
												}}
												size="sm"
												type="button"
												variant="outline"
											>
												<Send className="mr-2 h-4 w-4" />
												Send
											</Button>
										)}
									</TableCell>
								)}
							</TableRow>
						))}
					</TableBody>
				</Table>
			)}

			{selectedTemplate && (
				<TemplateDetailDialog
					onClose={() => setSelectedTemplate(null)}
					onTemplateUpdated={handleTemplateUpdated}
					open={!!selectedTemplate}
					templateSid={selectedTemplate.sid}
				/>
			)}

			<CreateTemplateDialog
				onClose={() => setIsCreateDialogOpen(false)}
				onTemplateCreated={handleTemplateCreated}
				open={isCreateDialogOpen}
			/>

			{bulkSendTemplate && (
				<BulkSendDialog
					onClose={() => setBulkSendTemplate(null)}
					onSuccess={() => {
						handleTemplateUpdated();
						setBulkSendTemplate(null);
					}}
					open={!!bulkSendTemplate}
					templateSummary={bulkSendTemplate}
				/>
			)}
		</div>
	);
}
