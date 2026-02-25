import { resolve } from "node:path";

export type BulkTemplateUploadFormat = "auto" | "json" | "csv";

export interface BulkTemplateUploadCliArgs {
	inputFile: string;
	format: BulkTemplateUploadFormat;
	reportFile?: string;
	dryRun: boolean;
}

export type ParseBulkTemplateUploadCliResult =
	| {
			type: "run";
			args: BulkTemplateUploadCliArgs;
	  }
	| {
			type: "help";
	  }
	| {
			type: "error";
			message: string;
	  };

export interface ParseBulkTemplateUploadCliParams {
	argv: string[];
	cwdPath: string;
}

interface CliParserState {
	inputFile?: string;
	format: BulkTemplateUploadFormat;
	reportFile?: string;
	dryRun: boolean;
}

type ParseSingleArgumentResult =
	| {
			type: "next";
			state: CliParserState;
			nextIndex: number;
	  }
	| {
			type: "result";
			result: ParseBulkTemplateUploadCliResult;
	  };

const FORMAT_BY_OPTION: Record<string, BulkTemplateUploadFormat> = {
	auto: "auto",
	json: "json",
	csv: "csv",
};

export const BULK_TEMPLATE_UPLOAD_CLI_USAGE = [
	"Usage: pnpm exec tsx scripts/whatsapp-template-upload.ts --input <path> [options]",
	"",
	"Options:",
	"  --input <path>         JSON or CSV file containing template rows (required)",
	"  --format <auto|json|csv>",
	"                         Input format (default: auto)",
	"  --report-file <path>   Report output path (default: report/whatsapp-template-upload-<timestamp>.json)",
	"  --dry-run              Validate and plan uploads without creating templates",
	"  --help                 Show this message",
].join("\n");

function parseRequiredValue(params: {
	argument: string;
	argv: string[];
	index: number;
}):
	| {
			success: true;
			value: string;
	  }
	| {
			success: false;
			message: string;
	  } {
	const value = params.argv[params.index + 1];
	if (!value) {
		return {
			success: false,
			message: `Missing value for ${params.argument}`,
		};
	}
	return {
		success: true,
		value,
	};
}

function createErrorResult(message: string): ParseSingleArgumentResult {
	return {
		type: "result",
		result: {
			type: "error",
			message,
		},
	};
}

function readOptionValue(params: {
	argument: string;
	argv: string[];
	index: number;
}): string | ParseSingleArgumentResult {
	const parsedValue = parseRequiredValue({
		argument: params.argument,
		argv: params.argv,
		index: params.index,
	});
	if (!parsedValue.success) {
		return createErrorResult(parsedValue.message);
	}
	return parsedValue.value;
}

function parseResolvedPathArgument(params: {
	argument: "--input" | "--report-file";
	key: "inputFile" | "reportFile";
	argv: string[];
	index: number;
	cwdPath: string;
	state: CliParserState;
}): ParseSingleArgumentResult {
	const optionValue = readOptionValue({
		argument: params.argument,
		argv: params.argv,
		index: params.index,
	});
	if (typeof optionValue !== "string") {
		return optionValue;
	}

	return {
		type: "next",
		nextIndex: params.index + 2,
		state: {
			...params.state,
			[params.key]: resolve(params.cwdPath, optionValue),
		},
	};
}

function parseFormatArgument(params: {
	argv: string[];
	index: number;
	state: CliParserState;
}): ParseSingleArgumentResult {
	const optionValue = readOptionValue({
		argument: "--format",
		argv: params.argv,
		index: params.index,
	});
	if (typeof optionValue !== "string") {
		return optionValue;
	}
	const parsedFormat = FORMAT_BY_OPTION[optionValue];
	if (!parsedFormat) {
		return createErrorResult(
			`Invalid format: ${optionValue}. Expected one of auto, json, csv.`,
		);
	}

	return {
		type: "next",
		nextIndex: params.index + 2,
		state: {
			...params.state,
			format: parsedFormat,
		},
	};
}

function parseSingleArgument(params: {
	argument: string;
	argv: string[];
	index: number;
	cwdPath: string;
	state: CliParserState;
}): ParseSingleArgumentResult {
	switch (params.argument) {
		case "--help":
			return {
				type: "result",
				result: { type: "help" },
			};

		case "--dry-run":
			return {
				type: "next",
				nextIndex: params.index + 1,
				state: {
					...params.state,
					dryRun: true,
				},
			};

		case "--input": {
			return parseResolvedPathArgument({
				argument: "--input",
				key: "inputFile",
				argv: params.argv,
				index: params.index,
				cwdPath: params.cwdPath,
				state: params.state,
			});
		}

		case "--format": {
			return parseFormatArgument({
				argv: params.argv,
				index: params.index,
				state: params.state,
			});
		}

		case "--report-file": {
			return parseResolvedPathArgument({
				argument: "--report-file",
				key: "reportFile",
				argv: params.argv,
				index: params.index,
				cwdPath: params.cwdPath,
				state: params.state,
			});
		}

		default:
			return {
				type: "result",
				result: {
					type: "error",
					message: `Unknown argument: ${params.argument}`,
				},
			};
	}
}

function buildRunResult(
	state: CliParserState,
): ParseBulkTemplateUploadCliResult {
	if (!state.inputFile) {
		return {
			type: "error",
			message: "Missing required --input argument",
		};
	}

	const args: BulkTemplateUploadCliArgs = {
		inputFile: state.inputFile,
		format: state.format,
		dryRun: state.dryRun,
	};
	if (state.reportFile) {
		args.reportFile = state.reportFile;
	}
	return {
		type: "run",
		args,
	};
}

export function parseBulkTemplateUploadCliArgs({
	argv,
	cwdPath,
}: ParseBulkTemplateUploadCliParams): ParseBulkTemplateUploadCliResult {
	let state: CliParserState = {
		format: "auto",
		dryRun: false,
	};
	let index = 0;

	while (index < argv.length) {
		const argument = argv[index];
		if (argument === undefined) {
			index += 1;
			continue;
		}

		const parseResult = parseSingleArgument({
			argument,
			argv,
			index,
			cwdPath,
			state,
		});
		if (parseResult.type === "result") {
			return parseResult.result;
		}

		state = parseResult.state;
		index = parseResult.nextIndex;
	}

	return buildRunResult(state);
}
