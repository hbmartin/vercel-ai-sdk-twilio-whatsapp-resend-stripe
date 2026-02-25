"use client";

import type { KeyboardEvent } from "react";
import { useRef } from "react";
import { Textarea } from "@/components/ui/textarea";
import type { NamedVariable, ValidationIssue } from "@/modules/whatsapp/domain";

interface TemplateBodyTextareaProps {
	value: string;
	onChange: (value: string) => void;
	namedVariables: NamedVariable[];
	errors: ValidationIssue[];
	warnings: ValidationIssue[];
	placeholder?: string;
	className?: string;
	id?: string;
}

/**
 * Specialized textarea for template body with:
 * - Auto-complete: typing `{` inserts `{{}}`
 * - Ignores second `{` when cursor is between `{{` and `}}`
 * - Displays errors, warnings, and extracted variables below
 */
export function TemplateBodyTextarea({
	value,
	onChange,
	namedVariables,
	errors,
	warnings,
	placeholder = "Hello {{customer_name}}, your order #{{order_number}} has been confirmed.",
	className,
	id,
}: TemplateBodyTextareaProps) {
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key !== "{") {
			return;
		}

		const textarea = textareaRef.current;
		if (!textarea) {
			return;
		}

		const { selectionStart, selectionEnd } = textarea;
		const beforeCursor = value.slice(0, selectionStart);
		const afterCursor = value.slice(selectionEnd);

		// Check if we're inside an existing `{{...}}` pattern
		// Look for `{{` before cursor without a matching `}}` between
		const lastOpenBracket = beforeCursor.lastIndexOf("{{");
		const lastCloseBracket = beforeCursor.lastIndexOf("}}");

		// If there's an unclosed `{{` before the cursor, check if `}}` follows
		if (lastOpenBracket > lastCloseBracket) {
			// We're inside `{{...` - check if `}}` comes after cursor
			const nextCloseBracket = afterCursor.indexOf("}}");
			if (nextCloseBracket !== -1) {
				// We're between `{{` and `}}` - ignore the `{`
				e.preventDefault();
				return;
			}
		}

		// Check if the character before cursor is `{` (user typed one `{`)
		if (beforeCursor.endsWith("{")) {
			// User just typed the first `{`, now typing second
			// Don't auto-insert, let them complete `{{` naturally
			return;
		}

		// Auto-complete: insert `{{}}` and place cursor in middle
		e.preventDefault();
		const newValue = `${beforeCursor}{{}}${afterCursor}`;
		onChange(newValue);

		// Position cursor between the brackets (after `{{`)
		requestAnimationFrame(() => {
			if (textarea) {
				const newPosition = selectionStart + 2;
				textarea.selectionStart = newPosition;
				textarea.selectionEnd = newPosition;
				textarea.focus();
			}
		});
	};

	return (
		<div className="space-y-2">
			<Textarea
				className={className}
				id={id}
				onChange={(e) => onChange(e.target.value)}
				onKeyDown={handleKeyDown}
				placeholder={placeholder}
				ref={textareaRef}
				value={value}
			/>

			{/* Errors */}
			{errors.length > 0 && (
				<div className="rounded-md bg-destructive/10 p-2 text-destructive text-sm">
					<ul className="list-inside list-disc space-y-1">
						{errors.map((error, idx) => (
							<li key={`${error.code}-${idx}`}>{error.message}</li>
						))}
					</ul>
				</div>
			)}

			{/* Warnings */}
			{warnings.length > 0 && (
				<div className="rounded-md bg-yellow-500/10 p-2 text-sm text-yellow-700">
					<ul className="list-inside list-disc space-y-1">
						{warnings.map((warning, idx) => (
							<li key={`${warning.code}-${idx}`}>{warning.message}</li>
						))}
					</ul>
				</div>
			)}

			{/* Extracted Variables */}
			{namedVariables.length > 0 && (
				<div className="flex flex-wrap gap-1.5">
					{namedVariables.map((variable) => (
						<span
							className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 font-mono text-primary text-xs"
							key={variable.name}
						>
							<span className="mr-1 text-muted-foreground">
								{variable.index}:
							</span>
							{variable.name}
						</span>
					))}
				</div>
			)}
		</div>
	);
}
