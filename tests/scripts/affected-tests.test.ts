import { describe, expect, it } from "vitest";
import type {
	AffectedTestsResult,
	CommandInvocation,
	CommandOutput,
	DependencyCruiserOutput,
	PartialRunResult,
	RunCommand,
	RunDependencyCruiser,
} from "@/scripts/affected-tests";
import {
	classifyChangedFiles,
	computeMirrorTestPaths,
	findAffectedTests,
	formatOutput,
	formatSummary,
	parseCliArguments,
} from "@/scripts/affected-tests";

interface MockRunnerOptions {
	unstagedPaths?: string[];
	stagedPaths?: string[];
	untrackedPaths?: string[];
	unstagedExitCode?: number;
	stagedExitCode?: number;
	untrackedExitCode?: number;
	depcruiseModules?: Array<{
		source: string;
		dependencies?: string[];
	}>;
	depcruiseExitCode?: number;
	depcruiseStderr?: string;
	depcruiseOutputRaw?: unknown;
	existingFiles?: Set<string>;
	allTestFiles?: string[];
}

function toNullSeparated(paths: string[]): string {
	if (paths.length === 0) {
		return "";
	}
	return `${paths.join("\0")}\0`;
}

function createDepcruiseOutput(
	modules: Array<{ source: string; dependencies?: string[] }>,
): {
	modules: Array<{ source: string; dependencies: Array<{ resolved: string }> }>;
} {
	return {
		modules: modules.map((moduleEntry) => ({
			source: moduleEntry.source,
			dependencies: (moduleEntry.dependencies ?? []).map((resolvedPath) => ({
				resolved: resolvedPath,
			})),
		})),
	};
}

function createMockDeps(options: MockRunnerOptions = {}) {
	const calls: CommandInvocation[] = [];

	const runCommand: RunCommand = async (
		invocation: CommandInvocation,
	): Promise<CommandOutput> => {
		calls.push(invocation);

		if (invocation.command === "git" && invocation.args.includes("--cached")) {
			return {
				exitCode: options.stagedExitCode ?? 0,
				stdout: toNullSeparated(options.stagedPaths ?? []),
				stderr: "",
			};
		}

		if (invocation.command === "git" && invocation.args.includes("ls-files")) {
			return {
				exitCode: options.untrackedExitCode ?? 0,
				stdout: toNullSeparated(options.untrackedPaths ?? []),
				stderr: "",
			};
		}

		if (invocation.command === "git" && invocation.args.includes("diff")) {
			return {
				exitCode: options.unstagedExitCode ?? 0,
				stdout: toNullSeparated(options.unstagedPaths ?? []),
				stderr: "",
			};
		}

		return { exitCode: 0, stdout: "", stderr: "" };
	};

	const runDependencyCruiser: RunDependencyCruiser =
		async (): Promise<DependencyCruiserOutput> => {
			if (options.depcruiseOutputRaw !== undefined) {
				return {
					exitCode: options.depcruiseExitCode ?? 0,
					output: options.depcruiseOutputRaw,
					stderr: options.depcruiseStderr ?? "",
				};
			}
			return {
				exitCode: options.depcruiseExitCode ?? 0,
				output: createDepcruiseOutput(options.depcruiseModules ?? []),
				stderr: options.depcruiseStderr ?? "",
			};
		};

	const existingFiles = options.existingFiles ?? new Set<string>();
	const fileExists = async (path: string) => existingFiles.has(path);

	const allTestFiles = options.allTestFiles ?? [];
	const collectAllTestFiles = async () => allTestFiles;

	return {
		runCommand,
		runDependencyCruiser,
		fileExists,
		collectAllTestFiles,
		calls,
	};
}

describe("parseCliArguments", () => {
	it("parses defaults", () => {
		const result = parseCliArguments({ argv: [] });

		expect(result).toEqual({
			type: "run",
			options: {
				base: undefined,
				run: false,
				verbose: false,
				outputMode: "paths",
			},
		});
	});

	it("parses --run flag", () => {
		const result = parseCliArguments({ argv: ["--run"] });

		expect(result).toEqual({
			type: "run",
			options: {
				base: undefined,
				run: true,
				verbose: false,
				outputMode: "paths",
			},
		});
	});

	it("parses --verbose flag", () => {
		const result = parseCliArguments({ argv: ["--verbose"] });

		expect(result).toEqual({
			type: "run",
			options: {
				base: undefined,
				run: false,
				verbose: true,
				outputMode: "paths",
			},
		});
	});

	it("parses --base with value", () => {
		const result = parseCliArguments({ argv: ["--base", "main"] });

		expect(result).toEqual({
			type: "run",
			options: {
				base: "main",
				run: false,
				verbose: false,
				outputMode: "paths",
			},
		});
	});

	it("parses --json output mode", () => {
		const result = parseCliArguments({ argv: ["--json"] });

		expect(result).toEqual({
			type: "run",
			options: {
				base: undefined,
				run: false,
				verbose: false,
				outputMode: "json",
			},
		});
	});

	it("parses --summary output mode", () => {
		const result = parseCliArguments({ argv: ["--summary"] });

		expect(result).toEqual({
			type: "run",
			options: {
				base: undefined,
				run: false,
				verbose: false,
				outputMode: "summary",
			},
		});
	});

	it("parses all flags combined", () => {
		const result = parseCliArguments({
			argv: ["--base", "develop", "--run", "--verbose", "--json"],
		});

		expect(result).toEqual({
			type: "run",
			options: {
				base: "develop",
				run: true,
				verbose: true,
				outputMode: "json",
			},
		});
	});

	it("returns help for --help", () => {
		const result = parseCliArguments({ argv: ["--help"] });

		expect(result).toEqual({ type: "help" });
	});

	it("returns error for unknown arguments", () => {
		const result = parseCliArguments({ argv: ["--wat"] });

		expect(result).toEqual({
			type: "error",
			message: "Unknown argument: --wat",
		});
	});

	it("returns error when --base is missing a value", () => {
		const result = parseCliArguments({ argv: ["--base"] });

		expect(result).toEqual({
			type: "error",
			message: "Missing value for --base",
		});
	});

	it("returns error for --json and --summary together", () => {
		const result = parseCliArguments({ argv: ["--json", "--summary"] });

		expect(result).toEqual({
			type: "error",
			message: "Cannot use --summary together with --json",
		});
	});

	it("returns error for --summary and --json together", () => {
		const result = parseCliArguments({ argv: ["--summary", "--json"] });

		expect(result).toEqual({
			type: "error",
			message: "Cannot use --json together with --summary",
		});
	});
});

describe("classifyChangedFiles", () => {
	it("classifies source files", () => {
		const result = classifyChangedFiles({
			files: [
				"modules/users/domain/user.ts",
				"app/api/route.ts",
				"components/Button.tsx",
				"lib/utils/format.ts",
			],
		});

		expect(result.sourceFiles).toEqual([
			"modules/users/domain/user.ts",
			"app/api/route.ts",
			"components/Button.tsx",
			"lib/utils/format.ts",
		]);
		expect(result.testFiles).toEqual([]);
		expect(result.testSupportFiles).toEqual([]);
		expect(result.globalConfigChanged).toBe(false);
	});

	it("classifies test files", () => {
		const result = classifyChangedFiles({
			files: [
				"tests/modules/users/user.test.ts",
				"tests/components/Button.test.tsx",
			],
		});

		expect(result.testFiles).toEqual([
			"tests/modules/users/user.test.ts",
			"tests/components/Button.test.tsx",
		]);
		expect(result.sourceFiles).toEqual([]);
	});

	it("classifies test support files", () => {
		const result = classifyChangedFiles({
			files: ["tests/support/factory.ts", "tests/mocks/db.ts"],
		});

		expect(result.testSupportFiles).toEqual([
			"tests/support/factory.ts",
			"tests/mocks/db.ts",
		]);
		expect(result.sourceFiles).toEqual([]);
		expect(result.testFiles).toEqual([]);
	});

	it("detects global config changes", () => {
		const result = classifyChangedFiles({
			files: ["vitest.config.ts"],
		});

		expect(result.globalConfigChanged).toBe(true);
	});

	it("detects setup file changes", () => {
		const result = classifyChangedFiles({
			files: ["tests/setup.ts"],
		});

		expect(result.globalConfigChanged).toBe(true);
	});

	it("detects global-setup file changes", () => {
		const result = classifyChangedFiles({
			files: ["tests/global-setup.ts"],
		});

		expect(result.globalConfigChanged).toBe(true);
	});

	it("detects tsconfig.json changes", () => {
		const result = classifyChangedFiles({
			files: ["tsconfig.json"],
		});

		expect(result.globalConfigChanged).toBe(true);
	});

	it("excludes .d.ts files from source", () => {
		const result = classifyChangedFiles({
			files: ["modules/users/types.d.ts"],
		});

		expect(result.sourceFiles).toEqual([]);
	});

	it("excludes .test. files from source classification", () => {
		const result = classifyChangedFiles({
			files: ["modules/users/user.test.ts"],
		});

		expect(result.sourceFiles).toEqual([]);
	});

	it("ignores unrelated files", () => {
		const result = classifyChangedFiles({
			files: ["README.md", ".eslintrc.js"],
		});

		expect(result.sourceFiles).toEqual([]);
		expect(result.testFiles).toEqual([]);
		expect(result.testSupportFiles).toEqual([]);
		expect(result.globalConfigChanged).toBe(false);
	});

	it("handles mixed file types", () => {
		const result = classifyChangedFiles({
			files: [
				"modules/users/domain/user.ts",
				"tests/modules/users/user.test.ts",
				"tests/support/factory.ts",
				"vitest.config.ts",
				"README.md",
			],
		});

		expect(result.sourceFiles).toEqual(["modules/users/domain/user.ts"]);
		expect(result.testFiles).toEqual(["tests/modules/users/user.test.ts"]);
		expect(result.testSupportFiles).toEqual(["tests/support/factory.ts"]);
		expect(result.globalConfigChanged).toBe(true);
	});
});

describe("computeMirrorTestPaths", () => {
	it("returns empty for no source files", () => {
		expect(computeMirrorTestPaths({ sourceFiles: [] })).toEqual([]);
	});

	it("generates .ts and .tsx test paths for a .ts source file", () => {
		const result = computeMirrorTestPaths({
			sourceFiles: ["modules/users/domain/user.ts"],
		});

		expect(result).toEqual([
			"tests/modules/users/domain/user.test.ts",
			"tests/modules/users/domain/user.test.tsx",
		]);
	});

	it("generates .ts and .tsx test paths for a .tsx source file", () => {
		const result = computeMirrorTestPaths({
			sourceFiles: ["components/Button.tsx"],
		});

		expect(result).toEqual([
			"tests/components/Button.test.ts",
			"tests/components/Button.test.tsx",
		]);
	});

	it("generates paths for multiple source files", () => {
		const result = computeMirrorTestPaths({
			sourceFiles: ["modules/users/domain/user.ts", "lib/utils/format.ts"],
		});

		expect(result).toHaveLength(4);
		expect(result).toContain("tests/modules/users/domain/user.test.ts");
		expect(result).toContain("tests/modules/users/domain/user.test.tsx");
		expect(result).toContain("tests/lib/utils/format.test.ts");
		expect(result).toContain("tests/lib/utils/format.test.tsx");
	});

	it("generates parens-stripped paths for Next.js route group segments", () => {
		const result = computeMirrorTestPaths({
			sourceFiles: ["app/(auth)/actions.ts"],
		});

		expect(result).toContain("tests/app/auth/actions.test.ts");
		expect(result).toContain("tests/app/auth/actions.test.tsx");
	});

	it("generates both original and stripped paths for route group files", () => {
		const result = computeMirrorTestPaths({
			sourceFiles: ["app/(auth)/actions.ts"],
		});

		// original (in case tests ARE placed under the parens path)
		expect(result).toContain("tests/app/(auth)/actions.test.ts");
		// stripped (conventional Next.js test placement)
		expect(result).toContain("tests/app/auth/actions.test.ts");
	});

	it("handles nested route groups", () => {
		const result = computeMirrorTestPaths({
			sourceFiles: ["app/(dashboard)/(settings)/page.tsx"],
		});

		expect(result).toContain("tests/app/dashboard/settings/page.test.ts");
		expect(result).toContain("tests/app/dashboard/settings/page.test.tsx");
	});
});

describe("formatOutput", () => {
	const baseResult: PartialRunResult = {
		runAll: false,
		testFiles: [
			"tests/modules/users/user.test.ts",
			"tests/modules/chat/message.test.ts",
		],
		strategyAFiles: ["tests/modules/users/user.test.ts"],
		strategyBFiles: ["tests/modules/chat/message.test.ts"],
		directTestFiles: [],
		consideredSourceFiles: [],
		excludedChangedFiles: [],
		rootsCruised: [],
	};

	it("outputs test files one per line in default mode", () => {
		const output = formatOutput({ result: baseResult, verbose: false });

		expect(output).toBe(
			"tests/modules/users/user.test.ts\ntests/modules/chat/message.test.ts",
		);
	});

	it("includes strategy details in verbose mode", () => {
		const output = formatOutput({ result: baseResult, verbose: true });

		expect(output).toContain("# Strategy A - dependency-cruiser (1):");
		expect(output).toContain("#   tests/modules/users/user.test.ts");
		expect(output).toContain("# Strategy B - mirror paths (1):");
		expect(output).toContain("#   tests/modules/chat/message.test.ts");
	});

	it("shows run-all reason when runAll is true", () => {
		const result: AffectedTestsResult = {
			...baseResult,
			runAll: true,
			runAllReason: "global config file changed",
		};
		const output = formatOutput({ result, verbose: false });

		expect(output).toContain("# Running all tests: global config file changed");
	});

	it("shows direct test changes in verbose mode", () => {
		const result: AffectedTestsResult = {
			...baseResult,
			directTestFiles: ["tests/modules/users/user.test.ts"],
		};
		const output = formatOutput({ result, verbose: true });

		expect(output).toContain("# Direct test changes (1):");
		expect(output).toContain("#   tests/modules/users/user.test.ts");
	});
});

describe("formatSummary", () => {
	it("prints readable summary content", () => {
		const summary = formatSummary({
			result: {
				runAll: false,
				testFiles: ["tests/modules/a.test.ts"],
				strategyAFiles: ["tests/modules/a.test.ts"],
				strategyBFiles: [],
				directTestFiles: [],
				consideredSourceFiles: ["modules/a.ts"],
				excludedChangedFiles: [],
				rootsCruised: ["tests", "modules"],
			},
		});

		expect(summary).toContain("Affected Tests Summary");
		expect(summary).toContain("Total affected tests: 1");
		expect(summary).toContain("- tests/modules/a.test.ts");
		expect(summary).toContain("Roots cruised: tests, modules");
	});

	it("shows excluded changed files", () => {
		const summary = formatSummary({
			result: {
				runAll: false,
				testFiles: [],
				strategyAFiles: [],
				strategyBFiles: [],
				directTestFiles: [],
				consideredSourceFiles: [],
				excludedChangedFiles: ["README.md"],
				rootsCruised: [],
			},
		});

		expect(summary).toContain("Excluded changed files");
		expect(summary).toContain("- README.md");
	});

	it("shows run-all status", () => {
		const summary = formatSummary({
			result: {
				runAll: true,
				runAllReason: "global config file changed",
				testFiles: ["tests/a.test.ts"],
				strategyAFiles: [],
				strategyBFiles: [],
				directTestFiles: [],
				consideredSourceFiles: [],
				excludedChangedFiles: [],
				rootsCruised: [],
			},
		});

		expect(summary).toContain("Run all: yes (global config file changed)");
	});
});

describe("findAffectedTests", () => {
	it("returns empty result when no files changed", async () => {
		const deps = createMockDeps({
			unstagedPaths: [],
			stagedPaths: [],
			untrackedPaths: [],
		});

		const result = await findAffectedTests({
			options: {},
			deps,
		});

		expect(result.testFiles).toEqual([]);
		expect(result.runAll).toBe(false);
	});

	it("returns all tests when global config changes", async () => {
		const allTests = ["tests/modules/a.test.ts", "tests/modules/b.test.ts"];
		const deps = createMockDeps({
			unstagedPaths: ["vitest.config.ts"],
			stagedPaths: [],
			untrackedPaths: [],
			allTestFiles: allTests,
		});

		const result = await findAffectedTests({
			options: {},
			deps,
		});

		expect(result.runAll).toBe(true);
		if (result.runAll) {
			expect(result.runAllReason).toBe("global config file changed");
		}
		expect(result.testFiles).toEqual(allTests);
	});

	it("includes directly changed test files", async () => {
		const deps = createMockDeps({
			unstagedPaths: ["tests/modules/users/user.test.ts"],
			stagedPaths: [],
			untrackedPaths: [],
			depcruiseModules: [{ source: "tests/modules/users/user.test.ts" }],
			existingFiles: new Set(["tests/modules/users/user.test.ts"]),
		});

		const result = await findAffectedTests({
			options: {},
			deps,
		});

		expect(result.testFiles).toContain("tests/modules/users/user.test.ts");
		expect(result.directTestFiles).toContain(
			"tests/modules/users/user.test.ts",
		);
	});

	it("finds direct related tests via BFS", async () => {
		const deps = createMockDeps({
			unstagedPaths: ["modules/users/domain/user.ts"],
			stagedPaths: [],
			untrackedPaths: [],
			depcruiseModules: [
				{ source: "modules/users/domain/user.ts" },
				{
					source: "tests/modules/users/user.test.ts",
					dependencies: ["modules/users/domain/user.ts"],
				},
			],
			existingFiles: new Set(["tests/modules/users/user.test.ts"]),
		});

		const result = await findAffectedTests({
			options: {},
			deps,
		});

		expect(result.strategyAFiles).toContain("tests/modules/users/user.test.ts");
		expect(result.testFiles).toContain("tests/modules/users/user.test.ts");
	});

	it("finds transitive related tests via BFS", async () => {
		const deps = createMockDeps({
			unstagedPaths: ["modules/a.ts"],
			stagedPaths: [],
			untrackedPaths: [],
			depcruiseModules: [
				{ source: "modules/a.ts" },
				{ source: "modules/barrel.ts", dependencies: ["modules/a.ts"] },
				{
					source: "tests/modules/transitive.test.ts",
					dependencies: ["modules/barrel.ts"],
				},
			],
			existingFiles: new Set(["tests/modules/transitive.test.ts"]),
		});

		const result = await findAffectedTests({
			options: {},
			deps,
		});

		expect(result.strategyAFiles).toContain("tests/modules/transitive.test.ts");
	});

	it("combines BFS and mirror-path results with dedup", async () => {
		const deps = createMockDeps({
			unstagedPaths: ["modules/users/domain/user.ts"],
			stagedPaths: [],
			untrackedPaths: [],
			depcruiseModules: [
				{ source: "modules/users/domain/user.ts" },
				{
					source: "tests/modules/users/user-service.test.ts",
					dependencies: ["modules/users/domain/user.ts"],
				},
			],
			existingFiles: new Set([
				"tests/modules/users/domain/user.test.ts",
				"tests/modules/users/user-service.test.ts",
			]),
		});

		const result = await findAffectedTests({
			options: {},
			deps,
		});

		expect(result.testFiles).toContain(
			"tests/modules/users/user-service.test.ts",
		);
		expect(result.testFiles).toContain(
			"tests/modules/users/domain/user.test.ts",
		);
		expect(result.strategyAFiles).toContain(
			"tests/modules/users/user-service.test.ts",
		);
		expect(result.strategyBFiles).toContain(
			"tests/modules/users/domain/user.test.ts",
		);
	});

	it("deduplicates test files from both strategies", async () => {
		const sharedFile = "tests/modules/users/user.test.ts";
		const deps = createMockDeps({
			unstagedPaths: ["modules/users/domain/user.ts"],
			stagedPaths: [],
			untrackedPaths: [],
			depcruiseModules: [
				{ source: "modules/users/domain/user.ts" },
				{
					source: sharedFile,
					dependencies: ["modules/users/domain/user.ts"],
				},
			],
			existingFiles: new Set([
				"tests/modules/users/domain/user.test.ts",
				sharedFile,
			]),
		});

		const result = await findAffectedTests({
			options: {},
			deps,
		});

		const occurrences = result.testFiles.filter((f) => f === sharedFile).length;
		expect(occurrences).toBe(1);
	});

	it("gracefully falls back when depcruise fails", async () => {
		const failingDepcruise: RunDependencyCruiser = async () => ({
			exitCode: 1,
			output: undefined,
			stderr: "depcruise crashed",
		});

		const deps = createMockDeps({
			unstagedPaths: ["modules/users/domain/user.ts"],
			stagedPaths: [],
			untrackedPaths: [],
			existingFiles: new Set(["tests/modules/users/domain/user.test.ts"]),
		});

		const result = await findAffectedTests({
			options: {},
			deps: {
				...deps,
				runDependencyCruiser: failingDepcruise,
			},
		});

		expect(result.testFiles).toContain(
			"tests/modules/users/domain/user.test.ts",
		);
	});

	it("passes base option to git commands", async () => {
		const deps = createMockDeps({
			unstagedPaths: [],
			stagedPaths: [],
			untrackedPaths: [],
		});

		await findAffectedTests({
			options: { base: "main" },
			deps,
		});

		const gitDiffCall = deps.calls.find(
			(c) => c.command === "git" && c.args.includes("main...HEAD"),
		);
		expect(gitDiffCall).toBeDefined();
	});

	it("marks non-graph changed files as excluded", async () => {
		const deps = createMockDeps({
			unstagedPaths: ["README.md"],
			stagedPaths: [],
			untrackedPaths: [],
			depcruiseModules: [],
		});

		const result = await findAffectedTests({
			options: {},
			deps,
		});

		expect(result.relatedTests ?? result.testFiles).toEqual([]);
		expect(result.excludedChangedFiles).toContain("README.md");
	});

	it("includes changed test files and BFS-found tests together", async () => {
		const deps = createMockDeps({
			unstagedPaths: ["modules/a.ts", "tests/changed-directly.test.ts"],
			stagedPaths: [],
			untrackedPaths: [],
			depcruiseModules: [
				{ source: "modules/a.ts" },
				{ source: "tests/changed-directly.test.ts" },
				{
					source: "tests/modules/transitive.test.ts",
					dependencies: ["modules/a.ts"],
				},
			],
			existingFiles: new Set([
				"tests/changed-directly.test.ts",
				"tests/modules/transitive.test.ts",
			]),
		});

		const result = await findAffectedTests({
			options: {},
			deps,
		});

		expect(result.testFiles).toContain("tests/changed-directly.test.ts");
		expect(result.testFiles).toContain("tests/modules/transitive.test.ts");
	});

	it("excludes deleted test files from results", async () => {
		const deps = createMockDeps({
			unstagedPaths: ["tests/modules/deleted.test.ts"],
			stagedPaths: [],
			untrackedPaths: [],
			depcruiseModules: [{ source: "tests/modules/deleted.test.ts" }],
			existingFiles: new Set(),
		});

		const result = await findAffectedTests({
			options: {},
			deps,
		});

		expect(result.testFiles).toEqual([]);
	});

	it("keeps existing tests and drops deleted ones", async () => {
		const deps = createMockDeps({
			unstagedPaths: [
				"tests/modules/existing.test.ts",
				"tests/modules/deleted.test.ts",
			],
			stagedPaths: [],
			untrackedPaths: [],
			depcruiseModules: [
				{ source: "tests/modules/existing.test.ts" },
				{ source: "tests/modules/deleted.test.ts" },
			],
			existingFiles: new Set(["tests/modules/existing.test.ts"]),
		});

		const result = await findAffectedTests({
			options: {},
			deps,
		});

		expect(result.testFiles).toEqual(["tests/modules/existing.test.ts"]);
		expect(result.testFiles).not.toContain("tests/modules/deleted.test.ts");
	});

	it("includes test support file dependents via BFS", async () => {
		const deps = createMockDeps({
			unstagedPaths: ["tests/support/helper.ts"],
			stagedPaths: [],
			untrackedPaths: [],
			depcruiseModules: [
				{ source: "tests/support/helper.ts" },
				{
					source: "tests/modules/helper-usage.test.ts",
					dependencies: ["tests/support/helper.ts"],
				},
			],
			existingFiles: new Set(["tests/modules/helper-usage.test.ts"]),
		});

		const result = await findAffectedTests({
			options: {},
			deps,
		});

		expect(result.testFiles).toContain("tests/modules/helper-usage.test.ts");
	});
});
