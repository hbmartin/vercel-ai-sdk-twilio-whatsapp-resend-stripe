"use client";

import { Label } from "@/components/ui/label";
import { substituteVariables } from "@/modules/whatsapp/domain";

const UNFILLED_PLACEHOLDER_REGEX = /\{\{\d+\}\}/;

export interface TemplateMessagePreviewProps {
	body: string;
	variableValues: Record<number, string>;
}

export function TemplateMessagePreview({
	body,
	variableValues,
}: TemplateMessagePreviewProps) {
	const previewText = substituteVariables(body, variableValues);
	const hasUnfilledPlaceholders = UNFILLED_PLACEHOLDER_REGEX.test(previewText);

	return (
		<div className="space-y-2">
			<div className="flex items-center justify-between">
				<Label className="font-medium text-sm">Preview</Label>
				<span className="text-muted-foreground text-xs">
					{previewText.length} characters
				</span>
			</div>
			<div className="rounded-md border bg-muted/50 p-3">
				<pre className="whitespace-pre-wrap font-sans text-sm">
					{previewText}
				</pre>
			</div>
			{hasUnfilledPlaceholders && (
				<p className="text-amber-600 text-xs">
					Some variables have not been filled in yet.
				</p>
			)}
		</div>
	);
}
