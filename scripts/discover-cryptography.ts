import { readdir, readFile, stat } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { cwd, stderr, stdout } from "node:process";
import { fileURLToPath } from "node:url";

const DEFAULT_ALLOWLIST_PATH =
	"docs/security/cryptography-discovery-allowlist.txt";
const SOURCE_FILE_REGEX = /\.[cm]?[jt]sx?$/;
const LINE_SPLIT_REGEX = /\r?\n/;
const SKIPPED_DIRECTORIES = new Set([
	".git",
	".next",
	"coverage",
	"dist",
	"node_modules",
]);
const ROOT_SCAN_PATHS = ["modules", "app", "scripts", "proxy.ts"] as const;

interface CryptoPattern {
	id: string;
	regex: RegExp;
}

const CRYPTO_PATTERNS: readonly CryptoPattern[] = [
	{ id: "node-create-hmac", regex: /\bcreateHmac\(/ },
	{ id: "node-create-hash", regex: /\bcreateHash\(/ },
	{ id: "node-create-cipheriv", regex: /\bcreateCipheriv\(/ },
	{ id: "node-create-decipheriv", regex: /\bcreateDecipheriv\(/ },
	{ id: "bcrypt-ts", regex: /from\s+["']bcrypt-ts["']/ },
	{ id: "otpauth-totp", regex: /\bOTPAuth\.TOTP\b/ },
];

export interface CryptographyFinding {
	patternId: string;
	filePath: string;
	lineNumber: number;
	lineText: string;
}

export interface CryptographyDiscoveryResult {
	rootDir: string;
	scannedFiles: number;
	findings: CryptographyFinding[];
}

export interface CryptographyDiscoveryOptions {
	rootDir: string;
	includeTests?: boolean | undefined;
}

export interface DiscoveryGateOptions extends CryptographyDiscoveryOptions {
	allowlistPath: string;
}

export interface DiscoveryGateResult {
	discovery: CryptographyDiscoveryResult;
	disallowedFindings: CryptographyFinding[];
}

interface CliOptions {
	rootDir: string;
	allowlistPath: string;
	includeTests: boolean;
	json: boolean;
}

type CliParseResult =
	| { type: "run"; options: CliOptions }
	| { type: "error"; message: string };
type ParseSingleCliArgumentResult =
	| { type: "next"; options: CliOptions; nextIndex: number }
	| { type: "error"; message: string };

const CLI_USAGE = [
	"Usage: pnpm exec tsx scripts/discover-cryptography.ts [options]",
	"",
	"Options:",
	"  --root <path>         Workspace root to scan (default: current working directory)",
	"  --allowlist <path>    Allowlist file path",
	"  --include-tests       Include tests in discovery",
	"  --json                Print JSON output",
].join("\n");

function normalizePath(pathValue: string): string {
	return pathValue.replaceAll("\\", "/");
}

function isTestPath(filePath: string): boolean {
	return (
		filePath.includes("/tests/") ||
		filePath.includes(".test.") ||
		filePath.includes(".spec.")
	);
}

async function collectSourceFiles(options: {
	rootDir: string;
	includeTests: boolean;
}): Promise<string[]> {
	const files: string[] = [];

	for (const pathEntry of ROOT_SCAN_PATHS) {
		const absolutePath = resolve(options.rootDir, pathEntry);
		await scanPath({
			absolutePath,
			rootDir: options.rootDir,
			includeTests: options.includeTests,
			files,
		});
	}

	return files.sort();
}

async function scanPath(params: {
	absolutePath: string;
	rootDir: string;
	includeTests: boolean;
	files: string[];
}): Promise<void> {
	const fileStats = await statOptional(params.absolutePath);
	if (!fileStats) {
		return;
	}

	if (fileStats.isFile()) {
		addFileWhenSource(params);
		return;
	}

	if (!fileStats.isDirectory()) {
		return;
	}

	const entries = await readdir(params.absolutePath, { withFileTypes: true });
	for (const entry of entries) {
		if (entry.isDirectory() && SKIPPED_DIRECTORIES.has(entry.name)) {
			continue;
		}
		await scanPath({
			...params,
			absolutePath: resolve(params.absolutePath, entry.name),
		});
	}
}

function addFileWhenSource(params: {
	absolutePath: string;
	rootDir: string;
	includeTests: boolean;
	files: string[];
}): void {
	const normalizedPath = normalizePath(params.absolutePath);
	if (!SOURCE_FILE_REGEX.test(normalizedPath)) {
		return;
	}

	const relativePath = normalizePath(
		relative(params.rootDir, params.absolutePath),
	);
	if (!params.includeTests && isTestPath(relativePath)) {
		return;
	}

	params.files.push(relativePath);
}

async function statOptional(
	absolutePath: string,
): Promise<Awaited<ReturnType<typeof stat>> | undefined> {
	try {
		return await stat(absolutePath);
	} catch {
		// Allow optional roots to be absent in partial checkouts.
		return undefined;
	}
}

export async function discoverCryptography(
	options: CryptographyDiscoveryOptions,
): Promise<CryptographyDiscoveryResult> {
	const rootDir = resolve(options.rootDir);
	const includeTests = options.includeTests ?? false;
	const sourceFiles = await collectSourceFiles({ rootDir, includeTests });
	const findings: CryptographyFinding[] = [];

	for (const relativeFilePath of sourceFiles) {
		const absoluteFilePath = resolve(rootDir, relativeFilePath);
		const contents = await readFile(absoluteFilePath, "utf8");
		const lines = contents.split(LINE_SPLIT_REGEX);

		for (const [index, line] of lines.entries()) {
			for (const pattern of CRYPTO_PATTERNS) {
				if (!pattern.regex.test(line)) {
					continue;
				}
				findings.push({
					patternId: pattern.id,
					filePath: relativeFilePath,
					lineNumber: index + 1,
					lineText: line.trim(),
				});
			}
		}
	}

	return {
		rootDir,
		scannedFiles: sourceFiles.length,
		findings,
	};
}

export function parseAllowlist(contents: string): Set<string> {
	const entries = new Set<string>();
	for (const rawLine of contents.split(LINE_SPLIT_REGEX)) {
		const line = rawLine.trim();
		if (!(line && !line.startsWith("#"))) {
			continue;
		}
		const [patternId, ...pathSegments] = line.split("|");
		const filePath = pathSegments.join("|").trim();
		if (!(patternId && filePath)) {
			continue;
		}
		entries.add(`${patternId.trim()}|${normalizePath(filePath)}`);
	}
	return entries;
}

export async function runDiscoveryGate(
	options: DiscoveryGateOptions,
): Promise<DiscoveryGateResult> {
	const discovery = await discoverCryptography({
		rootDir: options.rootDir,
		includeTests: options.includeTests,
	});
	const allowlistContents = await readFile(options.allowlistPath, "utf8");
	const allowlist = parseAllowlist(allowlistContents);
	const disallowedFindings = discovery.findings.filter(
		(finding) => !allowlist.has(`${finding.patternId}|${finding.filePath}`),
	);

	return {
		discovery,
		disallowedFindings,
	};
}

export function formatGateSummary(params: DiscoveryGateResult): string {
	const summaryLines = [
		"Cryptography discovery summary",
		`Scanned files: ${params.discovery.scannedFiles}`,
		`Findings: ${params.discovery.findings.length}`,
		`Disallowed findings: ${params.disallowedFindings.length}`,
	];

	if (params.disallowedFindings.length > 0) {
		summaryLines.push("");
		summaryLines.push("Disallowed findings:");
		for (const finding of params.disallowedFindings) {
			summaryLines.push(
				`- ${finding.patternId} ${finding.filePath}:${finding.lineNumber}`,
			);
		}
	}

	return summaryLines.join("\n");
}

export function parseCliArguments(params: {
	argv: string[];
	cwdPath: string;
}): CliParseResult {
	let options: CliOptions = {
		rootDir: params.cwdPath,
		allowlistPath: resolve(params.cwdPath, DEFAULT_ALLOWLIST_PATH),
		includeTests: false,
		json: false,
	};

	for (let index = 0; index < params.argv.length; index += 1) {
		const parsed = parseSingleCliArgument({
			argument: params.argv[index],
			index,
			argv: params.argv,
			cwdPath: params.cwdPath,
			options,
		});
		if (parsed.type === "error") {
			return parsed;
		}

		options = parsed.options;
		index = parsed.nextIndex - 1;
	}

	return { type: "run", options };
}

function parseSingleCliArgument(params: {
	argument: string | undefined;
	index: number;
	argv: string[];
	cwdPath: string;
	options: CliOptions;
}): ParseSingleCliArgumentResult {
	if (!params.argument) {
		return {
			type: "next",
			nextIndex: params.index + 1,
			options: params.options,
		};
	}

	switch (params.argument) {
		case "--include-tests":
			return {
				type: "next",
				nextIndex: params.index + 1,
				options: { ...params.options, includeTests: true },
			};
		case "--json":
			return {
				type: "next",
				nextIndex: params.index + 1,
				options: { ...params.options, json: true },
			};
		case "--root":
			return parsePathOption({
				optionName: "--root",
				index: params.index,
				argv: params.argv,
				options: params.options,
				update: (value, options) => ({
					...options,
					rootDir: resolve(params.cwdPath, value),
				}),
			});
		case "--allowlist":
			return parsePathOption({
				optionName: "--allowlist",
				index: params.index,
				argv: params.argv,
				options: params.options,
				update: (value, options) => ({
					...options,
					allowlistPath: resolve(params.cwdPath, value),
				}),
			});
		default:
			return {
				type: "error",
				message: `Unknown argument: ${params.argument}`,
			};
	}
}

function parsePathOption(params: {
	optionName: "--root" | "--allowlist";
	index: number;
	argv: string[];
	options: CliOptions;
	update: (value: string, options: CliOptions) => CliOptions;
}): ParseSingleCliArgumentResult {
	const optionValue = params.argv[params.index + 1];
	if (!optionValue) {
		return {
			type: "error",
			message: `Missing value for ${params.optionName}`,
		};
	}

	return {
		type: "next",
		nextIndex: params.index + 2,
		options: params.update(optionValue, params.options),
	};
}

export async function runDiscoverCryptographyCli(params: {
	argv: string[];
	cwdPath: string;
}): Promise<number> {
	const parsed = parseCliArguments({
		argv: params.argv,
		cwdPath: params.cwdPath,
	});
	if (parsed.type === "error") {
		stderr.write(`${parsed.message}\n\n${CLI_USAGE}\n`);
		return 1;
	}

	const gateResult = await runDiscoveryGate({
		rootDir: parsed.options.rootDir,
		allowlistPath: parsed.options.allowlistPath,
		includeTests: parsed.options.includeTests,
	});

	if (parsed.options.json) {
		stdout.write(`${JSON.stringify(gateResult, null, 2)}\n`);
	} else {
		stdout.write(`${formatGateSummary(gateResult)}\n`);
	}

	if (gateResult.disallowedFindings.length > 0) {
		return 1;
	}

	return 0;
}

const currentScriptPath = resolve(fileURLToPath(import.meta.url));
const invokedScriptPath = process.argv[1] ? resolve(process.argv[1]) : "";

if (invokedScriptPath === currentScriptPath) {
	runDiscoverCryptographyCli({
		argv: process.argv.slice(2),
		cwdPath: cwd(),
	})
		.then((exitCode) => {
			process.exitCode = exitCode;
		})
		.catch((error: unknown) => {
			stderr.write(`Crypto discovery failed: ${toErrorMessage(error)}\n`);
			process.exitCode = 1;
		});
}

function toErrorMessage(error: unknown): string {
	if (error instanceof Error) {
		return error.message;
	}

	return String(error);
}
