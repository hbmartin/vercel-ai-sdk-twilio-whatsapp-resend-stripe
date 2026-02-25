import { z } from "zod";
import { TemplateCategorySchema } from "@/modules/whatsapp/domain/template";

const trimmedRequiredString = z
	.string()
	.transform((value) => value.trim())
	.pipe(z.string().min(1));

const optionalTypeSchema = z
	.string()
	.transform((value) => value.trim())
	.transform((value) => (value.length === 0 ? undefined : value))
	.refine((value) => value === undefined || value === "text", {
		message: "type must be 'text' when provided",
	});

function normalizeLineEndings(value: string): string {
	return value.replace(/\r\n?/g, "\n");
}

export const bulkTemplateUploadInputRowSchema = z
	.object({
		type: optionalTypeSchema.optional(),
		friendlyName: trimmedRequiredString,
		language: trimmedRequiredString,
		category: trimmedRequiredString.pipe(TemplateCategorySchema),
		body: z.string().transform((value) => normalizeLineEndings(value)),
	})
	.strict()
	.transform((value) => ({
		friendlyName: value.friendlyName,
		language: value.language,
		category: value.category,
		body: value.body,
		...(value.type ? { type: value.type } : {}),
	}));

export type BulkTemplateUploadInputRow = z.infer<
	typeof bulkTemplateUploadInputRowSchema
>;

export interface BulkTemplateUploadInputWithRowNumber {
	rowNumber: number;
	row: BulkTemplateUploadInputRow;
}

export function validateBulkTemplateUploadInputRow(params: {
	rowNumber: number;
	row: unknown;
}):
	| {
			success: true;
			value: BulkTemplateUploadInputWithRowNumber;
	  }
	| {
			success: false;
			message: string;
	  } {
	const parsedRow = bulkTemplateUploadInputRowSchema.safeParse(params.row);
	if (!parsedRow.success) {
		const issueText = parsedRow.error.issues
			.map((issue) => {
				const path = issue.path.length > 0 ? issue.path.join(".") : "row";
				return `${path}: ${issue.message}`;
			})
			.join("; ");
		return {
			success: false,
			message: `Row ${params.rowNumber}: ${issueText}`,
		};
	}

	return {
		success: true,
		value: {
			rowNumber: params.rowNumber,
			row: parsedRow.data,
		},
	};
}
