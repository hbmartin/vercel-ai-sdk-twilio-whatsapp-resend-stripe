import { resolve } from "node:path";
import { cwd, stderr, stdout } from "node:process";
import { fileURLToPath } from "node:url";
import { createLogger } from "@/modules/kernel/observability";
import {
	BULK_TEMPLATE_UPLOAD_CLI_USAGE,
	parseBulkTemplateUploadCliArgs,
} from "@/scripts/whatsapp-template-upload/cli";
import {
	getBulkTemplateUploadExitCode,
	renderBulkTemplateUploadSummary,
	resolveDefaultReportFilePath,
	writeBulkTemplateUploadReport,
} from "@/scripts/whatsapp-template-upload/report";
import {
	createSetupErrorMessage,
	runBulkTemplateUpload,
} from "@/scripts/whatsapp-template-upload/runner";

export interface RunBulkTemplateUploadCliOptions {
	argv: string[];
	cwdPath: string;
	writeStdout?: (text: string) => void;
	writeStderr?: (text: string) => void;
	runUpload?: typeof runBulkTemplateUpload;
	writeReport?: typeof writeBulkTemplateUploadReport;
}

const logger = createLogger("bulk-template-upload.cli");

export async function runBulkTemplateUploadCli({
	argv,
	cwdPath,
	writeStdout,
	writeStderr,
	runUpload,
	writeReport,
}: RunBulkTemplateUploadCliOptions): Promise<number> {
	const printStdout = writeStdout ?? ((text: string) => stdout.write(text));
	const printStderr = writeStderr ?? ((text: string) => stderr.write(text));
	const executeUpload = runUpload ?? runBulkTemplateUpload;
	const writeUploadReport = writeReport ?? writeBulkTemplateUploadReport;

	const parseResult = parseBulkTemplateUploadCliArgs({ argv, cwdPath });
	if (parseResult.type === "help") {
		printStdout(`${BULK_TEMPLATE_UPLOAD_CLI_USAGE}\n`);
		return 0;
	}
	if (parseResult.type === "error") {
		printStderr(
			`${parseResult.message}\n\n${BULK_TEMPLATE_UPLOAD_CLI_USAGE}\n`,
		);
		return 2;
	}

	try {
		const report = await executeUpload(parseResult.args);
		const completedAtDate = new Date(report.completedAt);
		const reportFilePath =
			parseResult.args.reportFile ??
			resolveDefaultReportFilePath({
				cwdPath,
				completedAt: completedAtDate,
			});

		await writeUploadReport({
			report,
			reportFilePath,
		});

		printStdout(`${renderBulkTemplateUploadSummary(report.summary)}\n`);
		printStdout(`Report written to: ${reportFilePath}\n`);

		return getBulkTemplateUploadExitCode(report.summary);
	} catch (error) {
		const message = createSetupErrorMessage(error);
		logger.error({
			event: "bulk_template_upload.cli_failed",
			error: message,
			exception: error,
		});
		printStderr(`Bulk upload failed: ${message}\n`);
		return 2;
	}
}

const invokedScriptPath = process.argv[1] ? resolve(process.argv[1]) : "";
const modulePath = fileURLToPath(import.meta.url);

if (invokedScriptPath === modulePath) {
	runBulkTemplateUploadCli({
		argv: process.argv.slice(2),
		cwdPath: cwd(),
	})
		.then((exitCode) => {
			process.exitCode = exitCode;
		})
		.catch((error) => {
			const message = createSetupErrorMessage(error);
			stderr.write(`Bulk upload failed: ${message}\n`);
			process.exitCode = 2;
		});
}
