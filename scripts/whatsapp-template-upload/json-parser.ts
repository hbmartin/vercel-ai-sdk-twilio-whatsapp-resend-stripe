import { ValidationError } from "@/modules/kernel/domain";

export interface ParsedJsonRow {
	rowNumber: number;
	row: unknown;
}

function parseJsonOrUndefined(content: string): unknown | undefined {
	try {
		return JSON.parse(content);
	} catch {
		return undefined;
	}
}

export function parseTemplateJsonRows(content: string): ParsedJsonRow[] {
	const parsed = parseJsonOrUndefined(content);
	if (parsed === undefined) {
		throw new ValidationError("JSON parsing failed: invalid JSON syntax.");
	}

	if (!Array.isArray(parsed)) {
		throw new ValidationError(
			"JSON parsing failed: top-level value must be an array of template rows.",
		);
	}

	return parsed.map((row, index) => ({
		rowNumber: index + 1,
		row,
	}));
}
