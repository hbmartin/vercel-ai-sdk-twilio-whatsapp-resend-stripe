import { describe, expect, it, vi } from "vitest";
import { runBulkTemplateUploadCli } from "@/scripts/whatsapp-template-upload";
import {
	BULK_TEMPLATE_UPLOAD_CLI_USAGE,
	parseBulkTemplateUploadCliArgs,
} from "@/scripts/whatsapp-template-upload/cli";
import type { BulkTemplateUploadReport } from "@/scripts/whatsapp-template-upload/runner";

function buildReport(
	overrides: Partial<BulkTemplateUploadReport> = {},
): BulkTemplateUploadReport {
	return {
		startedAt: "2026-02-13T12:00:00.000Z",
		completedAt: "2026-02-13T12:00:02.000Z",
		inputFile: "/workspace/templates.json",
		inputFormat: "json",
		dryRun: false,
		summary: {
			total: 1,
			createdSubmitted: 1,
			createdNotSubmitted: 0,
			failed: 0,
			renamed: 0,
			dryRun: 0,
		},
		results: [],
		...overrides,
	};
}

describe("parseBulkTemplateUploadCliArgs", () => {
	it("parses required input with defaults", () => {
		const parsed = parseBulkTemplateUploadCliArgs({
			argv: ["--input", "templates.json"],
			cwdPath: "/workspace",
		});

		expect(parsed).toEqual({
			type: "run",
			args: {
				inputFile: "/workspace/templates.json",
				format: "auto",
				dryRun: false,
			},
		});
	});

	it("parses optional flags", () => {
		const parsed = parseBulkTemplateUploadCliArgs({
			argv: [
				"--input",
				"templates.csv",
				"--format",
				"csv",
				"--dry-run",
				"--report-file",
				"reports/latest.json",
			],
			cwdPath: "/workspace",
		});

		expect(parsed).toEqual({
			type: "run",
			args: {
				inputFile: "/workspace/templates.csv",
				format: "csv",
				dryRun: true,
				reportFile: "/workspace/reports/latest.json",
			},
		});
	});

	it("returns help result", () => {
		const parsed = parseBulkTemplateUploadCliArgs({
			argv: ["--help"],
			cwdPath: "/workspace",
		});

		expect(parsed).toEqual({ type: "help" });
	});

	it("returns error when input is missing", () => {
		const parsed = parseBulkTemplateUploadCliArgs({
			argv: ["--format", "json"],
			cwdPath: "/workspace",
		});

		expect(parsed).toEqual({
			type: "error",
			message: "Missing required --input argument",
		});
	});

	it("returns error for invalid format", () => {
		const parsed = parseBulkTemplateUploadCliArgs({
			argv: ["--input", "x", "--format", "yaml"],
			cwdPath: "/workspace",
		});

		expect(parsed).toEqual({
			type: "error",
			message: "Invalid format: yaml. Expected one of auto, json, csv.",
		});
	});
});

describe("runBulkTemplateUploadCli", () => {
	it("prints usage and exits 0 for help", async () => {
		const stdoutWrite = vi.fn();
		const stderrWrite = vi.fn();

		const exitCode = await runBulkTemplateUploadCli({
			argv: ["--help"],
			cwdPath: "/workspace",
			writeStdout: stdoutWrite,
			writeStderr: stderrWrite,
		});

		expect(exitCode).toBe(0);
		expect(stdoutWrite).toHaveBeenCalledWith(
			`${BULK_TEMPLATE_UPLOAD_CLI_USAGE}\n`,
		);
		expect(stderrWrite).not.toHaveBeenCalled();
	});

	it("returns exit code 1 when report has failures", async () => {
		const stdoutWrite = vi.fn();
		const runUpload = vi.fn().mockResolvedValue(
			buildReport({
				summary: {
					total: 2,
					createdSubmitted: 1,
					createdNotSubmitted: 0,
					failed: 1,
					renamed: 0,
					dryRun: 0,
				},
			}),
		);
		const writeReport = vi.fn().mockResolvedValue(undefined);

		const exitCode = await runBulkTemplateUploadCli({
			argv: ["--input", "templates.json"],
			cwdPath: "/workspace",
			writeStdout: stdoutWrite,
			writeStderr: vi.fn(),
			runUpload,
			writeReport,
		});

		expect(exitCode).toBe(1);
		expect(writeReport).toHaveBeenCalledTimes(1);
		expect(stdoutWrite).toHaveBeenCalledWith(
			expect.stringContaining("Bulk WhatsApp Template Upload Summary"),
		);
	});

	it("returns exit code 0 when all rows succeed", async () => {
		const runUpload = vi.fn().mockResolvedValue(buildReport());
		const writeReport = vi.fn().mockResolvedValue(undefined);

		const exitCode = await runBulkTemplateUploadCli({
			argv: ["--input", "templates.json"],
			cwdPath: "/workspace",
			writeStdout: vi.fn(),
			writeStderr: vi.fn(),
			runUpload,
			writeReport,
		});

		expect(exitCode).toBe(0);
	});

	it("returns setup exit code 2 when execution throws", async () => {
		const runUpload = vi.fn().mockRejectedValue(new Error("boom"));
		const stderrWrite = vi.fn();

		const exitCode = await runBulkTemplateUploadCli({
			argv: ["--input", "templates.json"],
			cwdPath: "/workspace",
			writeStdout: vi.fn(),
			writeStderr: stderrWrite,
			runUpload,
			writeReport: vi.fn(),
		});

		expect(exitCode).toBe(2);
		expect(stderrWrite).toHaveBeenCalledWith(
			expect.stringContaining("Bulk upload failed: boom"),
		);
	});
});
