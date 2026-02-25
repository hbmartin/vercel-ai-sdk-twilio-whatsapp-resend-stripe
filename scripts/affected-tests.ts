import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { stderr, stdout } from "node:process";
import { fileURLToPath } from "node:url";

const DEPENDENCY_CRUISE_ROOT_CANDIDATES = [
	"tests",
	"modules",
	"app",
	"components",
	"scripts",
	"hooks",
	"lib",
	"proxy.ts",
] as const;

const TEST_FILE_PATTERN = /^tests\/.*\.(test|spec)\.[cm]?[jt]sx?$/;
const SOURCE_FILE_PATTERN =
	/^(modules|app|components|lib|scripts|hooks)\/.*\.(ts|tsx)$/;
const TEST_SUPPORT_PATTERN = /^tests\/(support|mocks)\//;
const EXTENSION_PATTERN = /\.(ts|tsx)$/;
const ROUTE_GROUP_SEGMENT_PATTERN = /^\((.+)\)$/;

const GLOBAL_CONFIG_FILES = new Set([
	"tests/setup.ts",
	"tests/global-setup.ts",
	"vitest.config.ts",
	"tsconfig.json",
]);

export type OutputMode = "paths" | "json" | "summary";

const CLI_USAGE = [
	"Usage: pnpm exec tsx scripts/affected-tests.ts [options]",
	"",
	"Options:",
	"  --base <revision>   Git revision to diff against (default: compares working tree)",
	"  --run               Execute vitest with affected tests",
	"  --verbose           Show discovery details per test file",
	"  --json              Print JSON output",
	"  --summary           Print human-readable summary output",
	"  --help              Show this help message",
].join("\n");

export interface AffectedTestsOptions {
	base?: string;
	verbose?: boolean;
}

interface AffectedTestsResultBase {
	testFiles: string[];
	strategyAFiles: string[];
	strategyBFiles: string[];
	directTestFiles: string[];
	consideredSourceFiles: string[];
	excludedChangedFiles: string[];
	rootsCruised: string[];
}

export interface RunAllResult extends AffectedTestsResultBase {
	runAll: true;
	runAllReason: string;
}

export interface PartialRunResult extends AffectedTestsResultBase {
	runAll: false;
}

export type AffectedTestsResult = RunAllResult | PartialRunResult;

export interface AffectedTestsCliArguments {
	base?: string;
	run: boolean;
	verbose: boolean;
	outputMode: OutputMode;
}

export type ParseCliArgumentsResult =
	| {
			type: "run";
			options: AffectedTestsCliArguments;
	  }
	| {
			type: "help";
	  }
	| {
			type: "error";
			message: string;
	  };

interface ParseCliArgumentsOptions {
	argv: string[];
}

interface CliParserState {
	base?: string;
	run: boolean;
	verbose: boolean;
	outputMode: OutputMode;
}

type ParseSingleArgumentResult =
	| {
			type: "next";
			nextIndex: number;
			state: CliParserState;
	  }
	| {
			type: "result";
			result: ParseCliArgumentsResult;
	  };

export interface ClassifiedFiles {
	sourceFiles: string[];
	testFiles: string[];
	testSupportFiles: string[];
	globalConfigChanged: boolean;
}

export interface CommandInvocation {
	command: string;
	args: string[];
	cwdPath: string;
}

export interface CommandOutput {
	exitCode: number;
	stdout: string;
	stderr: string;
}

export type RunCommand = (
	invocation: CommandInvocation,
) => Promise<CommandOutput>;

export interface DependencyCruiserInvocation {
	rootDir: string;
	rootsCruised: string[];
}

export interface DependencyCruiserOutput {
	exitCode: number;
	output: unknown;
	stderr: string;
}

export type RunDependencyCruiser = (
	invocation: DependencyCruiserInvocation,
) => Promise<DependencyCruiserOutput>;

interface DependencyCruiserApi {
	cruise: (
		pathsToCruise: string[],
		cruiseOptions?: unknown,
		resolveOptions?: unknown,
		transpileOptions?: unknown,
	) => Promise<{ exitCode: number; output: unknown }>;
	extractDepcruiseOptions: (configPath: string) => Promise<unknown>;
	extractTsConfig: (configPath: string) => unknown;
}

interface DependencyCruiserDependency {
	resolved?: string;
}

interface DependencyCruiserModule {
	source: string;
	dependencies?: DependencyCruiserDependency[];
}

interface DependencyCruiserReport {
	modules: DependencyCruiserModule[];
}

interface FindAffectedTestsDeps {
	runCommand: RunCommand;
	runDependencyCruiser: RunDependencyCruiser;
	fileExists: (filePath: string) => Promise<boolean>;
	collectAllTestFiles: () => Promise<string[]>;
}

class AffectedTestsError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "AffectedTestsError";
	}
}

// --- CLI Parsing ---

export function parseCliArguments({
	argv,
}: ParseCliArgumentsOptions): ParseCliArgumentsResult {
	let state: CliParserState = {
		run: false,
		verbose: false,
		outputMode: "paths",
	};
	let index = 0;

	while (index < argv.length) {
		const argument = argv[index];
		if (!argument) {
			index += 1;
			continue;
		}

		const parseResult = parseSingleArgument({
			argument,
			argv,
			index,
			state,
		});
		if (parseResult.type === "result") {
			return parseResult.result;
		}

		state = parseResult.state;
		index = parseResult.nextIndex;
	}

	return {
		type: "run",
		options: {
			base: state.base,
			run: state.run,
			verbose: state.verbose,
			outputMode: state.outputMode,
		},
	};
}

function parseSingleArgument({
	argument,
	argv,
	index,
	state,
}: {
	argument: string;
	argv: string[];
	index: number;
	state: CliParserState;
}): ParseSingleArgumentResult {
	if (argument === "--help") {
		return {
			type: "result",
			result: { type: "help" },
		};
	}

	if (argument === "--run") {
		return {
			type: "next",
			nextIndex: index + 1,
			state: { ...state, run: true },
		};
	}

	if (argument === "--verbose") {
		return {
			type: "next",
			nextIndex: index + 1,
			state: { ...state, verbose: true },
		};
	}

	if (argument === "--base") {
		return parseBaseArgument({ argv, index, state });
	}

	if (argument === "--json") {
		if (state.outputMode === "summary") {
			return {
				type: "result",
				result: {
					type: "error",
					message: "Cannot use --json together with --summary",
				},
			};
		}
		return {
			type: "next",
			nextIndex: index + 1,
			state: { ...state, outputMode: "json" },
		};
	}

	if (argument === "--summary") {
		if (state.outputMode === "json") {
			return {
				type: "result",
				result: {
					type: "error",
					message: "Cannot use --summary together with --json",
				},
			};
		}
		return {
			type: "next",
			nextIndex: index + 1,
			state: { ...state, outputMode: "summary" },
		};
	}

	return {
		type: "result",
		result: {
			type: "error",
			message: `Unknown argument: ${argument}`,
		},
	};
}

function parseBaseArgument({
	argv,
	index,
	state,
}: {
	argv: string[];
	index: number;
	state: CliParserState;
}): ParseSingleArgumentResult {
	const baseValue = argv[index + 1];
	if (!baseValue) {
		return {
			type: "result",
			result: {
				type: "error",
				message: "Missing value for --base",
			},
		};
	}

	return {
		type: "next",
		nextIndex: index + 2,
		state: { ...state, base: baseValue },
	};
}

// --- File Classification ---

export function classifyChangedFiles({
	files,
}: {
	files: string[];
}): ClassifiedFiles {
	const sourceFiles: string[] = [];
	const testFiles: string[] = [];
	const testSupportFiles: string[] = [];
	let globalConfigChanged = false;

	for (const file of files) {
		if (GLOBAL_CONFIG_FILES.has(file)) {
			globalConfigChanged = true;
			continue;
		}

		if (TEST_FILE_PATTERN.test(file)) {
			testFiles.push(file);
			continue;
		}

		if (TEST_SUPPORT_PATTERN.test(file)) {
			testSupportFiles.push(file);
			continue;
		}

		if (isSourceFile({ file })) {
			sourceFiles.push(file);
		}
	}

	return { sourceFiles, testFiles, testSupportFiles, globalConfigChanged };
}

function isSourceFile({ file }: { file: string }): boolean {
	if (!SOURCE_FILE_PATTERN.test(file)) {
		return false;
	}
	if (file.includes(".test.") || file.endsWith(".d.ts")) {
		return false;
	}
	return true;
}

// --- Mirror Paths (Strategy B) ---

// Next.js route groups use parenthesized directory names like (auth), (chat).
// Tests conventionally mirror the source path without the parens, e.g.
// app/(auth)/actions.ts → tests/app/auth/actions.test.ts
function stripRouteGroupParens(filePath: string): string {
	return filePath
		.split("/")
		.map((segment) => segment.replace(ROUTE_GROUP_SEGMENT_PATTERN, "$1"))
		.join("/");
}

export function computeMirrorTestPaths({
	sourceFiles,
}: {
	sourceFiles: string[];
}): string[] {
	const paths: string[] = [];

	for (const file of sourceFiles) {
		const withoutExt = file.replace(EXTENSION_PATTERN, "");
		paths.push(`tests/${withoutExt}.test.ts`);
		paths.push(`tests/${withoutExt}.test.tsx`);

		const normalizedWithoutExt = stripRouteGroupParens(withoutExt);
		if (normalizedWithoutExt !== withoutExt) {
			paths.push(`tests/${normalizedWithoutExt}.test.ts`);
			paths.push(`tests/${normalizedWithoutExt}.test.tsx`);
		}
	}

	return paths;
}

// --- RunCommand (git operations) ---

const runCommandWithSpawn: RunCommand = async ({
	command,
	args,
	cwdPath,
}: CommandInvocation): Promise<CommandOutput> =>
	new Promise((resolveCommand) => {
		const childProcess = spawn(command, args, {
			cwd: cwdPath,
			stdio: ["ignore", "pipe", "pipe"],
		});

		let stdoutText = "";
		let stderrText = "";
		let settled = false;

		if (childProcess.stdout) {
			childProcess.stdout.setEncoding("utf8");
			childProcess.stdout.on("data", (chunk: string) => {
				stdoutText += chunk;
			});
		}

		if (childProcess.stderr) {
			childProcess.stderr.setEncoding("utf8");
			childProcess.stderr.on("data", (chunk: string) => {
				stderrText += chunk;
			});
		}

		childProcess.once("error", (error: Error) => {
			if (settled) {
				return;
			}

			settled = true;
			resolveCommand({
				exitCode: 1,
				stdout: stdoutText,
				stderr: `${stderrText}${error.message}`,
			});
		});

		childProcess.once("close", (exitCode: number | null) => {
			if (settled) {
				return;
			}

			settled = true;
			resolveCommand({
				exitCode: exitCode ?? 1,
				stdout: stdoutText,
				stderr: stderrText,
			});
		});
	});

// --- RunDependencyCruiser (JS API) ---

const runDependencyCruiserWithApi: RunDependencyCruiser = async ({
	rootDir,
	rootsCruised,
}: DependencyCruiserInvocation): Promise<DependencyCruiserOutput> => {
	try {
		const dependencyCruiserApi = await loadDependencyCruiserApi();
		const depcruiseOptions = await dependencyCruiserApi.extractDepcruiseOptions(
			resolve(rootDir, ".dependency-cruiser.js"),
		);
		const tsConfig = dependencyCruiserApi.extractTsConfig(
			resolve(rootDir, "tsconfig.json"),
		);
		const { cruiseOptions, resolveOptions } = splitCruiseAndResolveOptions({
			depcruiseOptions,
		});
		const cruiseResult = await dependencyCruiserApi.cruise(
			rootsCruised,
			cruiseOptions,
			resolveOptions,
			{ tsConfig },
		);

		return {
			exitCode: cruiseResult.exitCode,
			output: cruiseResult.output,
			stderr: "",
		};
	} catch (error: unknown) {
		return {
			exitCode: 1,
			output: undefined,
			stderr: toErrorMessage({ error }),
		};
	}
};

let cachedDependencyCruiserApi: Promise<DependencyCruiserApi> | undefined;

function loadDependencyCruiserApi(): Promise<DependencyCruiserApi> {
	if (!cachedDependencyCruiserApi) {
		cachedDependencyCruiserApi = buildDependencyCruiserApi();
	}

	return cachedDependencyCruiserApi;
}

async function buildDependencyCruiserApi(): Promise<DependencyCruiserApi> {
	const dependencyCruiserModule = (await import("dependency-cruiser")) as {
		cruise?: DependencyCruiserApi["cruise"];
	};
	const extractConfigModule = (await import(
		"dependency-cruiser/config-utl/extract-depcruise-options"
	)) as {
		default?: DependencyCruiserApi["extractDepcruiseOptions"];
	};
	const extractTsConfigModule = (await import(
		"dependency-cruiser/config-utl/extract-ts-config"
	)) as {
		default?: DependencyCruiserApi["extractTsConfig"];
	};

	const cruiseFunction = dependencyCruiserModule.cruise;
	const extractConfigFunction = extractConfigModule.default;
	const extractTsConfigFunction = extractTsConfigModule.default;
	if (!(cruiseFunction && extractConfigFunction && extractTsConfigFunction)) {
		throw new AffectedTestsError(
			"dependency-cruiser API is unavailable in this runtime.",
		);
	}

	return {
		cruise: cruiseFunction,
		extractDepcruiseOptions: extractConfigFunction,
		extractTsConfig: extractTsConfigFunction,
	};
}

function splitCruiseAndResolveOptions({
	depcruiseOptions,
}: {
	depcruiseOptions: unknown;
}): {
	cruiseOptions: Record<string, unknown>;
	resolveOptions: unknown;
} {
	const baseOptions =
		depcruiseOptions && typeof depcruiseOptions === "object"
			? (depcruiseOptions as Record<string, unknown>)
			: {};

	const {
		enhancedResolveOptions: resolveOptions,
		tsConfig: _tsConfig,
		...cruiseOptions
	} = baseOptions;

	return {
		cruiseOptions,
		resolveOptions,
	};
}

// --- Git Changed Files ---

async function collectChangedFilesFromGit({
	base,
	rootDir,
	runCommand,
}: {
	base?: string;
	rootDir: string;
	runCommand: RunCommand;
}): Promise<string[]> {
	const allFiles: string[] = [];

	if (base) {
		const paths = await collectGitPaths({
			rootDir,
			runCommand,
			args: [
				"diff",
				`${base}...HEAD`,
				"--name-only",
				"--diff-filter=ACMRTD",
				"-z",
			],
			commandDescription: "git diff (base)",
		});
		allFiles.push(...paths);
	} else {
		const [unstaged, staged, untracked] = await Promise.all([
			collectGitPaths({
				rootDir,
				runCommand,
				args: ["diff", "--name-only", "--diff-filter=ACMRTD", "-z"],
				commandDescription: "git diff (unstaged)",
			}),
			collectGitPaths({
				rootDir,
				runCommand,
				args: ["diff", "--cached", "--name-only", "--diff-filter=ACMRTD", "-z"],
				commandDescription: "git diff (staged)",
			}),
			collectGitPaths({
				rootDir,
				runCommand,
				args: ["ls-files", "--others", "--exclude-standard", "-z"],
				commandDescription: "git ls-files (untracked)",
			}),
		]);

		allFiles.push(...unstaged, ...staged, ...untracked);
	}

	return deduplicateAndSort(allFiles);
}

async function collectGitPaths({
	rootDir,
	runCommand,
	args,
	commandDescription,
}: {
	rootDir: string;
	runCommand: RunCommand;
	args: string[];
	commandDescription: string;
}): Promise<string[]> {
	const commandOutput = await runCommand({
		command: "git",
		args,
		cwdPath: rootDir,
	});

	if (commandOutput.exitCode !== 0) {
		throw new AffectedTestsError(
			`${commandDescription} failed with exit code ${commandOutput.exitCode}. ${commandOutput.stderr.trim()}`,
		);
	}

	return parseNullDelimitedPaths({ value: commandOutput.stdout });
}

function parseNullDelimitedPaths({ value }: { value: string }): string[] {
	return value
		.split("\0")
		.map((pathValue) => normalizePath(pathValue))
		.filter((pathValue) => pathValue.length > 0);
}

function normalizePath(pathValue: string): string {
	if (!pathValue) {
		return "";
	}

	const normalized = pathValue.replaceAll("\\", "/").trim();
	if (!normalized) {
		return "";
	}

	if (normalized.startsWith("./")) {
		return normalized.slice(2);
	}

	return normalized;
}

// --- Cruise Roots ---

async function collectExistingCruiseRoots({
	rootDir,
}: {
	rootDir: string;
}): Promise<string[]> {
	const roots: string[] = [];

	for (const candidatePath of DEPENDENCY_CRUISE_ROOT_CANDIDATES) {
		const absolutePath = resolve(rootDir, candidatePath);
		const fileStats = await statOptional({ absolutePath });
		if (!fileStats) {
			continue;
		}
		roots.push(candidatePath);
	}

	return roots;
}

async function statOptional({
	absolutePath,
}: {
	absolutePath: string;
}): Promise<Awaited<ReturnType<typeof stat>> | undefined> {
	try {
		return await stat(absolutePath);
	} catch {
		return undefined;
	}
}

// --- Dependency Cruiser Output Parsing ---

async function cruiseDependencies({
	rootDir,
	rootsCruised,
	runDependencyCruiser,
}: {
	rootDir: string;
	rootsCruised: string[];
	runDependencyCruiser: RunDependencyCruiser;
}): Promise<DependencyCruiserReport> {
	const depcruiseOutput = await runDependencyCruiser({
		rootDir,
		rootsCruised,
	});

	const parsedResult = parseDependencyCruiserOutput({
		output: depcruiseOutput.output,
	});
	if (parsedResult) {
		return parsedResult;
	}

	throw new AffectedTestsError(
		`dependency-cruiser output is not valid. Exit code: ${depcruiseOutput.exitCode}. ${depcruiseOutput.stderr.trim()}`,
	);
}

function parseDependencyCruiserOutput({
	output,
}: {
	output: unknown;
}): DependencyCruiserReport | undefined {
	if (typeof output === "string") {
		if (!output.trim()) {
			return undefined;
		}

		let parsedOutput: unknown;
		try {
			parsedOutput = JSON.parse(output);
		} catch {
			return undefined;
		}

		return isDependencyCruiserReport(parsedOutput) ? parsedOutput : undefined;
	}

	if (output === undefined) {
		return undefined;
	}

	return isDependencyCruiserReport(output) ? output : undefined;
}

function isDependencyCruiserReport(
	value: unknown,
): value is DependencyCruiserReport {
	if (!hasModulesProperty(value)) {
		return false;
	}

	const { modules } = value;
	if (!(modules && Array.isArray(modules))) {
		return false;
	}

	for (const moduleEntry of modules) {
		if (!isDependencyCruiserModuleEntry(moduleEntry)) {
			return false;
		}
	}

	return true;
}

function hasModulesProperty(value: unknown): value is { modules?: unknown } {
	return Boolean(value && typeof value === "object" && "modules" in value);
}

function isDependencyCruiserModuleEntry(
	moduleEntry: unknown,
): moduleEntry is { source: string; dependencies?: unknown } {
	if (!(moduleEntry && typeof moduleEntry === "object")) {
		return false;
	}

	if (!("source" in moduleEntry && typeof moduleEntry.source === "string")) {
		return false;
	}

	if (!("dependencies" in moduleEntry)) {
		return true;
	}

	const dependencies = (moduleEntry as { dependencies?: unknown }).dependencies;
	return dependencies === undefined || Array.isArray(dependencies);
}

// --- BFS Graph Traversal (Strategy A) ---

function buildReverseDependencies({
	modules,
}: {
	modules: DependencyCruiserModule[];
}): Map<string, Set<string>> {
	const reverseMap = new Map<string, Set<string>>();

	for (const moduleEntry of modules) {
		const importerPath = normalizePath(moduleEntry.source);
		if (!importerPath) {
			continue;
		}

		addModuleDependenciesToReverseMap({
			reverseMap,
			importerPath,
			dependencies: moduleEntry.dependencies ?? [],
		});
	}

	return reverseMap;
}

function addModuleDependenciesToReverseMap({
	reverseMap,
	importerPath,
	dependencies,
}: {
	reverseMap: Map<string, Set<string>>;
	importerPath: string;
	dependencies: DependencyCruiserDependency[];
}): void {
	for (const dependency of dependencies) {
		if (!dependency.resolved) {
			continue;
		}

		const dependencyPath = normalizePath(dependency.resolved);
		if (!dependencyPath) {
			continue;
		}

		const importers = reverseMap.get(dependencyPath) ?? new Set<string>();
		importers.add(importerPath);
		reverseMap.set(dependencyPath, importers);
	}
}

function collectWorkspaceModules({
	modules,
}: {
	modules: DependencyCruiserModule[];
}): Set<string> {
	return new Set(
		modules
			.map((moduleEntry) => normalizePath(moduleEntry.source))
			.filter((sourcePath) => sourcePath.length > 0),
	);
}

function addTransitiveRelatedTests({
	reverseDependencies,
	traversalSeeds,
	relatedTests,
}: {
	reverseDependencies: Map<string, Set<string>>;
	traversalSeeds: string[];
	relatedTests: Set<string>;
}): void {
	const visited = new Set<string>(traversalSeeds);
	const queue = [...traversalSeeds];

	while (queue.length > 0) {
		const currentPath = queue.shift() ?? "";
		const importers = currentPath
			? (reverseDependencies.get(currentPath) ?? new Set<string>())
			: new Set<string>();

		for (const importerPath of importers) {
			visitImporter({ importerPath, relatedTests, visited, queue });
		}
	}
}

function visitImporter({
	importerPath,
	relatedTests,
	visited,
	queue,
}: {
	importerPath: string;
	relatedTests: Set<string>;
	visited: Set<string>;
	queue: string[];
}): void {
	if (isTestFile(importerPath)) {
		relatedTests.add(importerPath);
	}

	if (visited.has(importerPath)) {
		return;
	}

	visited.add(importerPath);
	queue.push(importerPath);
}

function isTestFile(filePath: string): boolean {
	return TEST_FILE_PATTERN.test(filePath);
}

// --- Core Logic ---

export async function findAffectedTests({
	options,
	deps,
}: {
	options: AffectedTestsOptions;
	deps: FindAffectedTestsDeps;
}): Promise<AffectedTestsResult> {
	const rootDir = process.cwd();
	const changedFiles = await collectChangedFilesFromGit({
		base: options.base,
		rootDir,
		runCommand: deps.runCommand,
	});

	if (changedFiles.length === 0) {
		return emptyResult();
	}

	const classified = classifyChangedFiles({ files: changedFiles });

	if (classified.globalConfigChanged) {
		const allTests = await deps.collectAllTestFiles();
		return {
			runAll: true,
			runAllReason: "global config file changed",
			testFiles: allTests,
			strategyAFiles: [],
			strategyBFiles: [],
			directTestFiles: [],
			consideredSourceFiles: [],
			excludedChangedFiles: [],
			rootsCruised: [],
		};
	}

	const rootsCruised = await collectExistingCruiseRoots({ rootDir });

	let strategyAFiles: string[] = [];
	let consideredSourceFiles: string[] = [];
	let excludedChangedFiles: string[] = [];

	if (rootsCruised.length > 0) {
		try {
			const report = await cruiseDependencies({
				rootDir,
				rootsCruised,
				runDependencyCruiser: deps.runDependencyCruiser,
			});

			const traversalResult = findRelatedTestsInGraph({
				report,
				changedFiles,
			});

			strategyAFiles = traversalResult.relatedTests;
			consideredSourceFiles = traversalResult.consideredSourceFiles;
			excludedChangedFiles = traversalResult.excludedChangedFiles;
		} catch {
			stderr.write(
				"Warning: dependency-cruiser failed, continuing with mirror-path strategy only\n",
			);
		}
	}

	const strategyBFiles = await runStrategyB({
		sourceFiles: classified.sourceFiles,
		deps,
	});

	const allCandidates = deduplicateAndSort([
		...classified.testFiles,
		...strategyAFiles,
		...strategyBFiles,
	]);

	const allTestFiles = await filterExistingFiles({
		files: allCandidates,
		fileExists: deps.fileExists,
	});

	return {
		runAll: false,
		testFiles: allTestFiles,
		strategyAFiles,
		strategyBFiles,
		directTestFiles: classified.testFiles,
		consideredSourceFiles,
		excludedChangedFiles,
		rootsCruised,
	};
}

function findRelatedTestsInGraph({
	report,
	changedFiles,
}: {
	report: DependencyCruiserReport;
	changedFiles: string[];
}): {
	relatedTests: string[];
	consideredSourceFiles: string[];
	excludedChangedFiles: string[];
} {
	const workspaceModules = collectWorkspaceModules({
		modules: report.modules,
	});

	const reverseDependencies = buildReverseDependencies({
		modules: report.modules,
	});

	const changedTests = new Set(changedFiles.filter((f) => isTestFile(f)));
	const traversalSeeds = changedFiles.filter((f) => workspaceModules.has(f));

	const relatedTests = new Set<string>(changedTests);
	addTransitiveRelatedTests({
		reverseDependencies,
		traversalSeeds,
		relatedTests,
	});

	const excludedChangedFiles = changedFiles.filter(
		(f) => !(workspaceModules.has(f) || changedTests.has(f)) && f.length > 0,
	);

	return {
		relatedTests: deduplicateAndSort(Array.from(relatedTests)),
		consideredSourceFiles: deduplicateAndSort(traversalSeeds),
		excludedChangedFiles: deduplicateAndSort(excludedChangedFiles),
	};
}

async function runStrategyB({
	sourceFiles,
	deps,
}: {
	sourceFiles: string[];
	deps: FindAffectedTestsDeps;
}): Promise<string[]> {
	const candidates = computeMirrorTestPaths({ sourceFiles });
	const existing: string[] = [];

	for (const candidate of candidates) {
		if (await deps.fileExists(candidate)) {
			existing.push(candidate);
		}
	}

	return existing;
}

// --- Output Formatting ---

export function formatOutput({
	result,
	verbose,
}: {
	result: AffectedTestsResult;
	verbose: boolean;
}): string {
	const lines: string[] = [];

	if (result.runAll) {
		lines.push(`# Running all tests: ${result.runAllReason}`);
	}

	if (verbose) {
		lines.push(...formatVerboseSection({ result }));
	}

	for (const file of result.testFiles) {
		lines.push(file);
	}

	return lines.join("\n");
}

function formatVerboseSection({
	result,
}: {
	result: AffectedTestsResult;
}): string[] {
	const lines: string[] = [];

	lines.push(
		...formatFileGroup({
			label: "Direct test changes",
			files: result.directTestFiles,
		}),
	);
	lines.push(
		...formatFileGroup({
			label: "Strategy A - dependency-cruiser",
			files: result.strategyAFiles,
		}),
	);
	lines.push(
		...formatFileGroup({
			label: "Strategy B - mirror paths",
			files: result.strategyBFiles,
		}),
	);

	return lines;
}

function formatFileGroup({
	label,
	files,
}: {
	label: string;
	files: string[];
}): string[] {
	if (files.length === 0) {
		return [];
	}

	return [
		`# ${label} (${files.length}):`,
		...files.map((file) => `#   ${file}`),
	];
}

export function formatSummary({
	result,
}: {
	result: AffectedTestsResult;
}): string {
	const lines = [
		"Affected Tests Summary",
		"======================",
		`Run all: ${result.runAll ? `yes (${result.runAllReason})` : "no"}`,
		`Roots cruised: ${result.rootsCruised.join(", ") || "none"}`,
		`Considered source files: ${result.consideredSourceFiles.length}`,
		`Excluded changed files: ${result.excludedChangedFiles.length}`,
		`Direct test changes: ${result.directTestFiles.length}`,
		`Strategy A (BFS): ${result.strategyAFiles.length}`,
		`Strategy B (mirror): ${result.strategyBFiles.length}`,
		`Total affected tests: ${result.testFiles.length}`,
	];

	if (result.testFiles.length > 0) {
		lines.push("", "Affected tests", "--------------");
		for (const testPath of result.testFiles) {
			lines.push(`- ${testPath}`);
		}
	}

	if (result.excludedChangedFiles.length > 0) {
		lines.push("", "Excluded changed files", "----------------------");
		for (const excludedPath of result.excludedChangedFiles) {
			lines.push(`- ${excludedPath}`);
		}
	}

	return lines.join("\n");
}

// --- CLI Entry Point ---

export async function runAffectedTestsCli({
	argv,
}: ParseCliArgumentsOptions): Promise<number> {
	const parsed = parseCliArguments({ argv });

	if (parsed.type === "help") {
		stdout.write(`${CLI_USAGE}\n`);
		return 0;
	}

	if (parsed.type === "error") {
		stderr.write(`${parsed.message}\n\n${CLI_USAGE}\n`);
		return 1;
	}

	const deps = createProductionDeps();

	try {
		const result = await findAffectedTests({
			options: { base: parsed.options.base, verbose: parsed.options.verbose },
			deps,
		});

		switch (parsed.options.outputMode) {
			case "json":
				stdout.write(`${JSON.stringify(result, null, 2)}\n`);
				break;
			case "summary":
				stdout.write(`${formatSummary({ result })}\n`);
				break;
			default: {
				const output = formatOutput({
					result,
					verbose: parsed.options.verbose,
				});
				if (output.length > 0) {
					stdout.write(`${output}\n`);
				}
			}
		}

		if (result.testFiles.length === 0) {
			stderr.write("No affected test files found.\n");
			return 0;
		}

		if (parsed.options.run) {
			return runVitest({ testFiles: result.testFiles });
		}

		return 0;
	} catch (error: unknown) {
		stderr.write(
			`Affected test discovery failed: ${toErrorMessage({ error })}\n`,
		);
		return 2;
	}
}

// --- Production Deps ---

function createProductionDeps(): FindAffectedTestsDeps {
	return {
		runCommand: runCommandWithSpawn,
		runDependencyCruiser: runDependencyCruiserWithApi,
		fileExists: checkFileExists,
		collectAllTestFiles: collectAllTestFilesFromFs,
	};
}

async function checkFileExists(filePath: string): Promise<boolean> {
	const fileStats = await statOptional({
		absolutePath: resolve(process.cwd(), filePath),
	});
	return fileStats !== undefined;
}

async function collectAllTestFilesFromFs(): Promise<string[]> {
	const { readdir } = await import("node:fs/promises");
	const entries = await readdir("tests", { recursive: true });
	const testFiles = entries
		.filter((entry) => TEST_FILE_PATTERN.test(`tests/${entry}`))
		.map((entry) => `tests/${entry}`);
	return testFiles.sort();
}

// --- Vitest Runner ---

function runVitest({ testFiles }: { testFiles: string[] }): Promise<number> {
	return new Promise((resolvePromise) => {
		const child = spawn(
			"pnpm",
			["exec", "vitest", "run", "--silent=passed-only", ...testFiles],
			{ stdio: "inherit" },
		);

		child.on("close", (code) => {
			resolvePromise(code ?? 1);
		});
	});
}

// --- Helpers ---

function emptyResult(): AffectedTestsResult {
	return {
		runAll: false,
		testFiles: [],
		strategyAFiles: [],
		strategyBFiles: [],
		directTestFiles: [],
		consideredSourceFiles: [],
		excludedChangedFiles: [],
		rootsCruised: [],
	};
}

async function filterExistingFiles({
	files,
	fileExists,
}: {
	files: string[];
	fileExists: (filePath: string) => Promise<boolean>;
}): Promise<string[]> {
	const results = await Promise.all(
		files.map(async (file) => ({ file, exists: await fileExists(file) })),
	);
	return results.filter((r) => r.exists).map((r) => r.file);
}

function deduplicateAndSort(files: string[]): string[] {
	return [...new Set(files)].sort();
}

function toErrorMessage({ error }: { error: unknown }): string {
	if (error instanceof Error) {
		return error.message;
	}
	return String(error);
}

// --- Direct Invocation ---

const currentScriptPath = resolve(fileURLToPath(import.meta.url));
const invokedScriptPath = process.argv[1] ? resolve(process.argv[1]) : "";

if (invokedScriptPath === currentScriptPath) {
	runAffectedTestsCli({
		argv: process.argv.slice(2),
	})
		.then((exitCode) => {
			process.exitCode = exitCode;
		})
		.catch((error: unknown) => {
			stderr.write(`Unexpected failure: ${toErrorMessage({ error })}\n`);
			process.exitCode = 1;
		});
}
