import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type {
	BulkTemplateUploadReport,
	BulkTemplateUploadSummary,
} from "./runner";

export interface WriteBulkTemplateUploadReportParams {
	report: BulkTemplateUploadReport;
	reportFilePath: string;
	mkdirAll?: (path: string) => Promise<void>;
	writeTextFile?: (path: string, content: string) => Promise<void>;
}

function pad(value: number): string {
	return String(value).padStart(2, "0");
}

export function formatReportTimestamp(date: Date): string {
	const year = date.getUTCFullYear();
	const month = pad(date.getUTCMonth() + 1);
	const day = pad(date.getUTCDate());
	const hours = pad(date.getUTCHours());
	const minutes = pad(date.getUTCMinutes());
	const seconds = pad(date.getUTCSeconds());
	return `${year}${month}${day}-${hours}${minutes}${seconds}`;
}

export function resolveDefaultReportFilePath(params: {
	cwdPath: string;
	completedAt: Date;
}): string {
	const timestamp = formatReportTimestamp(params.completedAt);
	return resolve(
		params.cwdPath,
		"report",
		`whatsapp-template-upload-${timestamp}.json`,
	);
}

export async function writeBulkTemplateUploadReport({
	report,
	reportFilePath,
	mkdirAll,
	writeTextFile,
}: WriteBulkTemplateUploadReportParams): Promise<void> {
	const createDirectory =
		mkdirAll ??
		(async (path: string) => {
			await mkdir(path, { recursive: true });
		});
	const writeContent =
		writeTextFile ??
		(async (path: string, content: string) => {
			await writeFile(path, content, "utf8");
		});

	await createDirectory(dirname(reportFilePath));
	await writeContent(reportFilePath, `${JSON.stringify(report, null, 2)}\n`);
}

export function renderBulkTemplateUploadSummary(
	summary: BulkTemplateUploadSummary,
): string {
	return [
		"Bulk WhatsApp Template Upload Summary",
		"------------------------------------",
		`Total rows: ${summary.total}`,
		`Created + submitted: ${summary.createdSubmitted}`,
		`Created not submitted: ${summary.createdNotSubmitted}`,
		`Failed: ${summary.failed}`,
		`Renamed: ${summary.renamed}`,
		`Dry run rows: ${summary.dryRun}`,
	].join("\n");
}

export function getBulkTemplateUploadExitCode(
	summary: BulkTemplateUploadSummary,
): number {
	if (summary.failed > 0) {
		return 1;
	}
	return 0;
}
