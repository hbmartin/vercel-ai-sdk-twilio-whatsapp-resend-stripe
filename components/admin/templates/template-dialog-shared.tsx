"use client";

import { Badge } from "@/components/ui/badge";
import type { Template } from "@/modules/whatsapp/domain";

export function areAllVariablesFilled(
	template: Template | null,
	values: Record<number, string>,
): boolean {
	if (!template) {
		return true;
	}
	return template.variables.every((v) => {
		const value = values[v.index];
		return value !== undefined && value.trim() !== "";
	});
}

interface TemplateBadgesProps {
	language: string;
	contentType: string;
}

export function TemplateBadges({ language, contentType }: TemplateBadgesProps) {
	return (
		<div className="flex items-center gap-2">
			<Badge variant="outline">{language}</Badge>
			<Badge variant="secondary">{contentType}</Badge>
		</div>
	);
}

interface TemplateErrorAlertProps {
	error: string;
}

export function TemplateErrorAlert({ error }: TemplateErrorAlertProps) {
	return (
		<div className="rounded-md bg-destructive/10 p-3 text-destructive text-sm">
			{error}
		</div>
	);
}
