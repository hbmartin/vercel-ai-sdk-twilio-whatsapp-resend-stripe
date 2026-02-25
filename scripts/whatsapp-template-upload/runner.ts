import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { z } from "zod";
import { AppError, isAppError, ValidationError } from "@/modules/kernel/domain";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { TemplateUseCases, ValidationIssue } from "@/modules/whatsapp";
import { extractVariables } from "@/modules/whatsapp/domain/template";
import { validateTextTemplate } from "@/modules/whatsapp/domain/template-validation";
import type {
	BulkTemplateUploadCliArgs,
	BulkTemplateUploadFormat,
} from "./cli";
import { parseTemplateCsvRows } from "./csv-parser";
import {
	type FriendlyNameVersionResult,
	reserveFriendlyNameWithVersion,
} from "./friendly-name-versioning";
import {
	type BulkTemplateUploadInputRow,
	validateBulkTemplateUploadInputRow,
} from "./input-schema";
import { parseTemplateJsonRows } from "./json-parser";
import { normalizeTemplateBodyVariables } from "./variable-normalization";

export type BulkTemplateUploadRowStatus =
	| "created_submitted"
	| "created_not_submitted"
	| "failed"
	| "dry_run";

export interface BulkTemplateUploadResultRow {
	rowNumber: number;
	originalFriendlyName?: string;
	finalFriendlyName?: string;
	renamed: boolean;
	status: BulkTemplateUploadRowStatus;
	submittedForApproval: boolean;
	templateSid?: string;
	warnings: string[];
	errors: string[];
}

export interface BulkTemplateUploadSummary {
	total: number;
	createdSubmitted: number;
	createdNotSubmitted: number;
	failed: number;
	renamed: number;
	dryRun: number;
}

export interface BulkTemplateUploadReport {
	startedAt: string;
	completedAt: string;
	inputFile: string;
	inputFormat: Exclude<BulkTemplateUploadFormat, "auto">;
	dryRun: boolean;
	summary: BulkTemplateUploadSummary;
	results: BulkTemplateUploadResultRow[];
}

export interface RunBulkTemplateUploadDependencies {
	templateUseCases?: TemplateUseCasesForUpload;
	logger?: Logger;
	readFileUtf8?: (path: string) => Promise<string>;
}

type TemplateUseCasesForUpload = Pick<
	TemplateUseCases,
	"listTemplates" | "createTemplate"
>;

interface RawInputRow {
	rowNumber: number;
	row: unknown;
}

interface PreparedUploadRow {
	rowNumber: number;
	row: BulkTemplateUploadInputRow;
	finalFriendlyName: string;
	renamed: boolean;
	normalizedBody: string;
	warnings: string[];
}

type InitialCreateAttempt =
	| {
			kind: "created";
			row: BulkTemplateUploadResultRow;
	  }
	| {
			kind: "warning_retry";
			prepared: PreparedUploadRow;
			warningIssues: ValidationIssue[];
	  }
	| {
			kind: "failed";
			row: BulkTemplateUploadResultRow;
	  };

const validationIssueSchema = z.object({
	severity: z.enum(["error", "warning"]),
	code: z.string(),
	message: z.string(),
	field: z.string().optional(),
});

async function getDefaultTemplateUseCases(): Promise<TemplateUseCasesForUpload> {
	const module = await import("@/app/composition/whatsapp");
	return module.getTemplateUseCases();
}

function resolveInputFormat(params: {
	cliFormat: BulkTemplateUploadFormat;
	inputFilePath: string;
}): Exclude<BulkTemplateUploadFormat, "auto"> {
	if (params.cliFormat !== "auto") {
		return params.cliFormat;
	}

	const extension = extname(params.inputFilePath).toLowerCase();
	if (extension === ".json") {
		return "json";
	}
	if (extension === ".csv") {
		return "csv";
	}

	throw new ValidationError(
		"Unable to infer input format from file extension. Use --format json or --format csv.",
	);
}

function parseRawRows(params: {
	content: string;
	inputFormat: Exclude<BulkTemplateUploadFormat, "auto">;
}): RawInputRow[] {
	return params.inputFormat === "json"
		? parseTemplateJsonRows(params.content)
		: parseTemplateCsvRows(params.content);
}

function extractFriendlyName(row: unknown): string | undefined {
	if (!row || typeof row !== "object" || Array.isArray(row)) {
		return undefined;
	}

	const candidate = (row as Record<string, unknown>)["friendlyName"];
	return typeof candidate === "string" ? candidate : undefined;
}

function createFailedRow(params: {
	rowNumber: number;
	error: string;
	originalFriendlyName?: string;
	finalFriendlyName?: string;
	renamed?: boolean;
	warnings?: string[];
}): BulkTemplateUploadResultRow {
	return {
		rowNumber: params.rowNumber,
		originalFriendlyName: params.originalFriendlyName,
		finalFriendlyName: params.finalFriendlyName,
		renamed: params.renamed ?? false,
		status: "failed",
		submittedForApproval: false,
		warnings: params.warnings ?? [],
		errors: [params.error],
	};
}

function createCreatedRow(params: {
	prepared: PreparedUploadRow;
	templateSid: string;
	submittedForApproval: boolean;
	warnings: string[];
}): BulkTemplateUploadResultRow {
	return {
		rowNumber: params.prepared.rowNumber,
		originalFriendlyName: params.prepared.row.friendlyName,
		finalFriendlyName: params.prepared.finalFriendlyName,
		renamed: params.prepared.renamed,
		status: params.submittedForApproval
			? "created_submitted"
			: "created_not_submitted",
		submittedForApproval: params.submittedForApproval,
		templateSid: params.templateSid,
		warnings: params.warnings,
		errors: [],
	};
}

function collectWarningOnlyIssues(
	error: unknown,
): ValidationIssue[] | undefined {
	if (!isAppError(error) || error.code !== "template:validation_failed") {
		return undefined;
	}

	const details = (error.details ?? {}) as { issues?: unknown };
	const parsedIssues = z.array(validationIssueSchema).safeParse(details.issues);
	if (!parsedIssues.success || parsedIssues.data.length === 0) {
		return undefined;
	}

	if (parsedIssues.data.some((issue) => issue.severity !== "warning")) {
		return undefined;
	}

	return parsedIssues.data;
}

function formatIssue(issue: ValidationIssue): string {
	return issue.field ? `${issue.field}: ${issue.message}` : issue.message;
}

function describeError(error: unknown): string {
	if (isAppError(error)) {
		return `${error.code}: ${error.message}`;
	}
	if (error instanceof Error) {
		return error.message;
	}
	return String(error);
}

function collectSummary(
	rows: BulkTemplateUploadResultRow[],
): BulkTemplateUploadSummary {
	const summary: BulkTemplateUploadSummary = {
		total: rows.length,
		createdSubmitted: 0,
		createdNotSubmitted: 0,
		failed: 0,
		renamed: 0,
		dryRun: 0,
	};

	for (const row of rows) {
		if (row.renamed) {
			summary.renamed += 1;
		}
		if (row.status === "created_submitted") {
			summary.createdSubmitted += 1;
			continue;
		}
		if (row.status === "created_not_submitted") {
			summary.createdNotSubmitted += 1;
			continue;
		}
		if (row.status === "dry_run") {
			summary.dryRun += 1;
			continue;
		}
		summary.failed += 1;
	}

	return summary;
}

function toSummaryLogDetails(
	summary: BulkTemplateUploadSummary,
): Record<string, unknown> {
	return {
		total: summary.total,
		createdSubmitted: summary.createdSubmitted,
		createdNotSubmitted: summary.createdNotSubmitted,
		failed: summary.failed,
		renamed: summary.renamed,
		dryRun: summary.dryRun,
	};
}

function runDryValidation(
	prepared: PreparedUploadRow,
): BulkTemplateUploadResultRow {
	const variables = extractVariables(prepared.normalizedBody);
	const validation = validateTextTemplate({
		friendlyName: prepared.finalFriendlyName,
		body: prepared.normalizedBody,
		variables,
	});

	if (!validation.valid) {
		return createFailedRow({
			rowNumber: prepared.rowNumber,
			originalFriendlyName: prepared.row.friendlyName,
			finalFriendlyName: prepared.finalFriendlyName,
			renamed: prepared.renamed,
			warnings: prepared.warnings,
			error: validation.errors.map(formatIssue).join("; "),
		});
	}

	return {
		rowNumber: prepared.rowNumber,
		originalFriendlyName: prepared.row.friendlyName,
		finalFriendlyName: prepared.finalFriendlyName,
		renamed: prepared.renamed,
		status: "dry_run",
		submittedForApproval: false,
		warnings: [
			...prepared.warnings,
			...validation.warnings.map((warning) => formatIssue(warning)),
		],
		errors: [],
	};
}

function createTemplateInput(prepared: PreparedUploadRow) {
	return {
		type: "text" as const,
		friendlyName: prepared.finalFriendlyName,
		language: prepared.row.language,
		category: prepared.row.category,
		body: prepared.normalizedBody,
	};
}

function collectPreparedRowWarnings(params: {
	reservedName: FriendlyNameVersionResult;
}): string[] {
	const warnings: string[] = [];
	if (params.reservedName.warning) {
		warnings.push(params.reservedName.warning);
	}
	return warnings;
}

function prepareUploadRow(params: {
	rowNumber: number;
	row: BulkTemplateUploadInputRow;
	reservedNames: Set<string>;
}): PreparedUploadRow | BulkTemplateUploadResultRow {
	let normalizedBody: string;
	try {
		const bodyResult = normalizeTemplateBodyVariables({
			body: params.row.body,
			rowNumber: params.rowNumber,
		});
		normalizedBody = bodyResult.normalizedBody;
	} catch (error) {
		return createFailedRow({
			rowNumber: params.rowNumber,
			originalFriendlyName: params.row.friendlyName,
			error: describeError(error),
		});
	}

	const reservedName = reserveFriendlyNameWithVersion({
		friendlyName: params.row.friendlyName,
		reservedNames: params.reservedNames,
	});
	const warnings = collectPreparedRowWarnings({ reservedName });

	return {
		rowNumber: params.rowNumber,
		row: params.row,
		finalFriendlyName: reservedName.friendlyName,
		renamed: reservedName.renamed,
		normalizedBody,
		warnings,
	};
}

function isFailedRow(
	value: PreparedUploadRow | BulkTemplateUploadResultRow,
): value is BulkTemplateUploadResultRow {
	return "status" in value && value.status === "failed";
}

function releaseReservedName(params: {
	prepared: PreparedUploadRow;
	reservedNames: Set<string>;
}): void {
	params.reservedNames.delete(params.prepared.finalFriendlyName);
}

async function tryCreateWithAutoSubmit(params: {
	prepared: PreparedUploadRow;
	templateUseCases: TemplateUseCasesForUpload;
	logger: Logger;
}): Promise<InitialCreateAttempt> {
	const input = createTemplateInput(params.prepared);

	try {
		const created = await params.templateUseCases.createTemplate({
			input,
			acknowledgeWarnings: false,
			autoSubmitApproval: true,
		});
		const warnings = [
			...params.prepared.warnings,
			...(created.autoSubmitError ? [created.autoSubmitError] : []),
			...created.warnings.map(formatIssue),
		];
		return {
			kind: "created",
			row: createCreatedRow({
				prepared: params.prepared,
				templateSid: created.template.sid,
				submittedForApproval: created.submittedForApproval,
				warnings,
			}),
		};
	} catch (error) {
		const warningIssues = collectWarningOnlyIssues(error);
		if (warningIssues) {
			return {
				kind: "warning_retry",
				prepared: params.prepared,
				warningIssues,
			};
		}

		params.logger.error({
			event: "bulk_template_upload.create_failed",
			error: describeError(error),
			details: {
				rowNumber: params.prepared.rowNumber,
				friendlyName: params.prepared.finalFriendlyName,
			},
		});
		return {
			kind: "failed",
			row: createFailedRow({
				rowNumber: params.prepared.rowNumber,
				originalFriendlyName: params.prepared.row.friendlyName,
				finalFriendlyName: params.prepared.finalFriendlyName,
				renamed: params.prepared.renamed,
				warnings: params.prepared.warnings,
				error: describeError(error),
			}),
		};
	}
}

async function retryCreateWithoutSubmit(params: {
	prepared: PreparedUploadRow;
	warningIssues: ValidationIssue[];
	templateUseCases: TemplateUseCasesForUpload;
	logger: Logger;
}): Promise<BulkTemplateUploadResultRow> {
	const input = createTemplateInput(params.prepared);
	const warnings = [
		...params.prepared.warnings,
		...params.warningIssues.map((issue) => formatIssue(issue)),
	];

	try {
		const created = await params.templateUseCases.createTemplate({
			input,
			acknowledgeWarnings: true,
			autoSubmitApproval: false,
		});
		warnings.push(
			"Template created with warnings; approval submission was skipped.",
		);
		return createCreatedRow({
			prepared: params.prepared,
			templateSid: created.template.sid,
			submittedForApproval: false,
			warnings,
		});
	} catch (error) {
		params.logger.error({
			event: "bulk_template_upload.create_retry_failed",
			error: describeError(error),
			details: {
				rowNumber: params.prepared.rowNumber,
				friendlyName: params.prepared.finalFriendlyName,
			},
		});
		return createFailedRow({
			rowNumber: params.prepared.rowNumber,
			originalFriendlyName: params.prepared.row.friendlyName,
			finalFriendlyName: params.prepared.finalFriendlyName,
			renamed: params.prepared.renamed,
			warnings,
			error: describeError(error),
		});
	}
}

async function runUploadRow(params: {
	rowNumber: number;
	row: BulkTemplateUploadInputRow;
	dryRun: boolean;
	reservedNames: Set<string>;
	templateUseCases: TemplateUseCasesForUpload;
	logger: Logger;
}): Promise<BulkTemplateUploadResultRow> {
	const preparedOrFailed = prepareUploadRow({
		rowNumber: params.rowNumber,
		row: params.row,
		reservedNames: params.reservedNames,
	});
	if (isFailedRow(preparedOrFailed)) {
		return preparedOrFailed;
	}

	if (params.dryRun) {
		const dryRunResult = runDryValidation(preparedOrFailed);
		if (dryRunResult.status === "failed") {
			releaseReservedName({
				prepared: preparedOrFailed,
				reservedNames: params.reservedNames,
			});
		}
		return dryRunResult;
	}

	const initialAttempt = await tryCreateWithAutoSubmit({
		prepared: preparedOrFailed,
		templateUseCases: params.templateUseCases,
		logger: params.logger,
	});
	if (initialAttempt.kind === "created") {
		return initialAttempt.row;
	}
	if (initialAttempt.kind === "failed") {
		releaseReservedName({
			prepared: preparedOrFailed,
			reservedNames: params.reservedNames,
		});
		return initialAttempt.row;
	}

	const retryResult = await retryCreateWithoutSubmit({
		prepared: initialAttempt.prepared,
		warningIssues: initialAttempt.warningIssues,
		templateUseCases: params.templateUseCases,
		logger: params.logger,
	});
	if (retryResult.status === "failed") {
		releaseReservedName({
			prepared: initialAttempt.prepared,
			reservedNames: params.reservedNames,
		});
	}
	return retryResult;
}

function splitValidAndInvalidRows(rawRows: RawInputRow[]): {
	validRows: Array<{ rowNumber: number; row: BulkTemplateUploadInputRow }>;
	invalidRows: BulkTemplateUploadResultRow[];
} {
	const validRows: Array<{
		rowNumber: number;
		row: BulkTemplateUploadInputRow;
	}> = [];
	const invalidRows: BulkTemplateUploadResultRow[] = [];

	for (const rawRow of rawRows) {
		const validated = validateBulkTemplateUploadInputRow({
			rowNumber: rawRow.rowNumber,
			row: rawRow.row,
		});
		if (!validated.success) {
			invalidRows.push(
				createFailedRow({
					rowNumber: rawRow.rowNumber,
					originalFriendlyName: extractFriendlyName(rawRow.row),
					error: validated.message,
				}),
			);
			continue;
		}
		validRows.push(validated.value);
	}

	return { validRows, invalidRows };
}

async function buildReservedNames(params: {
	validRows: Array<{ rowNumber: number; row: BulkTemplateUploadInputRow }>;
	templateUseCases: TemplateUseCasesForUpload;
}): Promise<Set<string>> {
	const reservedNames = new Set<string>();
	if (params.validRows.length === 0) {
		return reservedNames;
	}

	const existing = await params.templateUseCases.listTemplates({
		bypassCache: true,
	});
	for (const template of existing.templates) {
		reservedNames.add(template.friendlyName);
	}
	return reservedNames;
}

function runRowsSequentially(params: {
	rows: Array<{ rowNumber: number; row: BulkTemplateUploadInputRow }>;
	dryRun: boolean;
	reservedNames: Set<string>;
	templateUseCases: TemplateUseCasesForUpload;
	logger: Logger;
}): Promise<BulkTemplateUploadResultRow[]> {
	return params.rows.reduce<Promise<BulkTemplateUploadResultRow[]>>(
		async (pendingRows, currentRow) => {
			const results = await pendingRows;
			const nextResult = await runUploadRow({
				rowNumber: currentRow.rowNumber,
				row: currentRow.row,
				dryRun: params.dryRun,
				reservedNames: params.reservedNames,
				templateUseCases: params.templateUseCases,
				logger: params.logger,
			});
			results.push(nextResult);
			return results;
		},
		Promise.resolve([]),
	);
}

export async function runBulkTemplateUpload(
	args: BulkTemplateUploadCliArgs,
	dependencies: RunBulkTemplateUploadDependencies = {},
): Promise<BulkTemplateUploadReport> {
	const logger = dependencies.logger ?? createLogger("bulk-template-upload");
	const templateUseCases =
		dependencies.templateUseCases ?? (await getDefaultTemplateUseCases());
	const readFileUtf8 =
		dependencies.readFileUtf8 ?? ((path: string) => readFile(path, "utf8"));

	const startedAt = new Date();
	const inputFormat = resolveInputFormat({
		cliFormat: args.format,
		inputFilePath: args.inputFile,
	});
	const inputContent = await readFileUtf8(args.inputFile);
	const rawRows = parseRawRows({ content: inputContent, inputFormat });
	const splitRows = splitValidAndInvalidRows(rawRows);
	const reservedNames = await buildReservedNames({
		validRows: splitRows.validRows,
		templateUseCases,
	});
	const uploadedRows = await runRowsSequentially({
		rows: splitRows.validRows,
		dryRun: args.dryRun,
		reservedNames,
		templateUseCases,
		logger,
	});

	const results = [...splitRows.invalidRows, ...uploadedRows].sort(
		(left, right) => left.rowNumber - right.rowNumber,
	);
	const report: BulkTemplateUploadReport = {
		startedAt: startedAt.toISOString(),
		completedAt: new Date().toISOString(),
		inputFile: args.inputFile,
		inputFormat,
		dryRun: args.dryRun,
		summary: collectSummary(results),
		results,
	};

	if (report.summary.failed > 0) {
		logger.warn({
			event: "bulk_template_upload.completed_with_failures",
			details: toSummaryLogDetails(report.summary),
		});
	} else {
		logger.info({
			event: "bulk_template_upload.completed",
			details: toSummaryLogDetails(report.summary),
		});
	}

	return report;
}

export function createSetupErrorMessage(error: unknown): string {
	if (error instanceof AppError) {
		return `${error.code}: ${error.message}`;
	}
	if (error instanceof Error) {
		return error.message;
	}
	return String(error);
}
