import type { Dirent } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { cwd, stderr, stdout } from "node:process";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const EXCLUDED_DIRECTORY_NAMES = new Set([
	".git",
	".next",
	"coverage",
	"dist",
	"node_modules",
	"report",
]);
const TEST_DIRECTORY_NAMES = new Set(["tests", "__tests__"]);
const TYPESCRIPT_FILE_SUFFIX = ".ts";
const TYPE_DEFINITION_FILE_SUFFIX = ".d.ts";

const CLI_USAGE = [
	"Usage: pnpm exec tsx scripts/discover-cache-policies.ts [options]",
	"",
	"Options:",
	"  --root <path>       Workspace root to scan (default: current working directory)",
	"  --include-tests     Include tests/** and **/__tests__/** in discovery",
	"  --json              Print JSON instead of a text summary",
	"  --help              Show this help message",
].join("\n");

export interface DiscoverCachePoliciesOptions {
	rootDir: string;
	includeTests?: boolean;
}

export interface DiscoveredCachePolicy {
	moduleName: string;
	variableName: string;
	policyName: string;
	policyNameExpression: string;
	ttlExpression: string;
	ttlSeconds?: number;
	hasShouldCache: boolean;
	buildKeyExpression: string;
	schemaExpression: string;
	paramsTypeExpression: string;
	valueTypeExpression: string;
	filePath: string;
	isExported: boolean;
}

export interface DiscoverCachePoliciesResult {
	rootDir: string;
	scannedFiles: number;
	policies: DiscoveredCachePolicy[];
}

export interface DiscoverCachePoliciesCliArguments {
	rootDir: string;
	includeTests: boolean;
	json: boolean;
}

export type ParseCliArgumentsResult =
	| {
			type: "run";
			options: DiscoverCachePoliciesCliArguments;
	  }
	| {
			type: "help";
	  }
	| {
			type: "error";
			message: string;
	  };

interface ExtractCachePoliciesFromSourceArgs {
	sourceText: string;
	filePath: string;
	relativeFilePath: string;
}

interface ParseCliArgumentsOptions {
	argv: string[];
	cwdPath: string;
}

interface CollectTypeScriptFilesOptions {
	directoryPath: string;
	rootDir: string;
	includeTests: boolean;
}

type DirectoryEntry = Dirent<string>;

interface ExtractPoliciesFromStatementArgs {
	statement: ts.VariableStatement;
	sourceFile: ts.SourceFile;
	relativeFilePath: string;
	cachePolicyTypeNames: ReadonlySet<string>;
}

interface ExtractPolicyFromDeclarationArgs {
	declaration: ts.VariableDeclaration;
	sourceFile: ts.SourceFile;
	relativeFilePath: string;
	isExported: boolean;
	cachePolicyTypeNames: ReadonlySet<string>;
}

interface CliParserState {
	includeTests: boolean;
	json: boolean;
	rootDir: string;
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

export async function discoverCachePolicies({
	rootDir,
	includeTests = false,
}: DiscoverCachePoliciesOptions): Promise<DiscoverCachePoliciesResult> {
	const resolvedRoot = resolve(rootDir);
	const files = await collectTypeScriptFiles({
		directoryPath: resolvedRoot,
		rootDir: resolvedRoot,
		includeTests,
	});
	const policies = await readPoliciesFromFiles({
		files,
		rootDir: resolvedRoot,
	});

	return {
		rootDir: resolvedRoot,
		scannedFiles: files.length,
		policies: sortPolicies({ policies }),
	};
}

export function extractCachePoliciesFromSource({
	sourceText,
	filePath,
	relativeFilePath,
}: ExtractCachePoliciesFromSourceArgs): DiscoveredCachePolicy[] {
	const sourceFile = ts.createSourceFile(
		filePath,
		sourceText,
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TS,
	);
	const cachePolicyTypeNames = collectCachePolicyTypeNames({ sourceFile });
	const policies: DiscoveredCachePolicy[] = [];

	for (const statement of sourceFile.statements) {
		if (!ts.isVariableStatement(statement)) {
			continue;
		}

		const statementPolicies = extractPoliciesFromVariableStatement({
			statement,
			sourceFile,
			relativeFilePath,
			cachePolicyTypeNames,
		});
		policies.push(...statementPolicies);
	}

	return policies;
}

export function parseCliArguments({
	argv,
	cwdPath,
}: ParseCliArgumentsOptions): ParseCliArgumentsResult {
	let state: CliParserState = {
		includeTests: false,
		json: false,
		rootDir: cwdPath,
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
			cwdPath,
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
			rootDir: state.rootDir,
			includeTests: state.includeTests,
			json: state.json,
		},
	};
}

export function formatCachePolicySummary({
	result,
}: {
	result: DiscoverCachePoliciesResult;
}): string {
	const lines = [
		"Cache Policy Summary",
		"====================",
		`Root: ${result.rootDir}`,
		`Scanned TypeScript files: ${result.scannedFiles}`,
		`Discovered cache policies: ${result.policies.length}`,
		"",
		"Policies By Module",
		"------------------",
	];
	lines.push(...buildModuleSummaryLines({ result }));
	lines.push("", "Policy Details", "--------------");
	lines.push(...buildPolicyDetailsLines({ result }));
	return lines.join("\n");
}

export async function runDiscoverCachePoliciesCli({
	argv,
	cwdPath,
}: ParseCliArgumentsOptions): Promise<number> {
	const parsedArguments = parseCliArguments({ argv, cwdPath });
	if (parsedArguments.type === "help") {
		stdout.write(`${CLI_USAGE}\n`);
		return 0;
	}

	if (parsedArguments.type === "error") {
		stderr.write(`${parsedArguments.message}\n\n${CLI_USAGE}\n`);
		return 1;
	}

	const result = await discoverCachePolicies(parsedArguments.options);
	if (parsedArguments.options.json) {
		stdout.write(`${JSON.stringify(result, null, 2)}\n`);
		return 0;
	}

	stdout.write(`${formatCachePolicySummary({ result })}\n`);
	return 0;
}

async function readPoliciesFromFiles({
	files,
	rootDir,
}: {
	files: string[];
	rootDir: string;
}): Promise<DiscoveredCachePolicy[]> {
	const policies: DiscoveredCachePolicy[] = [];

	for (const filePath of files) {
		const sourceText = await readFile(filePath, "utf8");
		const relativeFilePath = toPosixPath(relative(rootDir, filePath));
		policies.push(
			...extractCachePoliciesFromSource({
				sourceText,
				filePath,
				relativeFilePath,
			}),
		);
	}

	return policies;
}

function sortPolicies({ policies }: { policies: DiscoveredCachePolicy[] }) {
	return [...policies].sort((left, right) => {
		const moduleComparison = left.moduleName.localeCompare(right.moduleName);
		if (moduleComparison !== 0) {
			return moduleComparison;
		}

		const nameComparison = left.policyName.localeCompare(right.policyName);
		if (nameComparison !== 0) {
			return nameComparison;
		}

		return left.variableName.localeCompare(right.variableName);
	});
}

function extractPoliciesFromVariableStatement({
	statement,
	sourceFile,
	relativeFilePath,
	cachePolicyTypeNames,
}: ExtractPoliciesFromStatementArgs): DiscoveredCachePolicy[] {
	const isExported = hasExportModifier({ statement });
	const policies: DiscoveredCachePolicy[] = [];

	for (const declaration of statement.declarationList.declarations) {
		const policy = extractPolicyFromDeclaration({
			declaration,
			sourceFile,
			relativeFilePath,
			isExported,
			cachePolicyTypeNames,
		});
		if (policy) {
			policies.push(policy);
		}
	}

	return policies;
}

function extractPolicyFromDeclaration({
	declaration,
	sourceFile,
	relativeFilePath,
	isExported,
	cachePolicyTypeNames,
}: ExtractPolicyFromDeclarationArgs): DiscoveredCachePolicy | undefined {
	if (!ts.isIdentifier(declaration.name)) {
		return undefined;
	}

	const typeNode = getCachePolicyTypeNode({
		declaration,
		cachePolicyTypeNames,
	});
	if (!typeNode) {
		return undefined;
	}

	const objectLiteral = getObjectLiteralInitializer({ declaration });
	if (!objectLiteral) {
		return undefined;
	}

	return buildDiscoveredPolicy({
		declarationName: declaration.name.text,
		typeNode,
		objectLiteral,
		sourceFile,
		relativeFilePath,
		isExported,
	});
}

function getCachePolicyTypeNode({
	declaration,
	cachePolicyTypeNames,
}: {
	declaration: ts.VariableDeclaration;
	cachePolicyTypeNames: ReadonlySet<string>;
}): ts.TypeReferenceNode | undefined {
	const declarationType = declaration.type;
	if (!(declarationType && ts.isTypeReferenceNode(declarationType))) {
		return undefined;
	}

	const typeReferenceName = getTypeReferenceName({ typeNode: declarationType });
	if (!typeReferenceName) {
		return undefined;
	}

	const isCachePolicyType =
		typeReferenceName === "CachePolicy" ||
		cachePolicyTypeNames.has(typeReferenceName);
	return isCachePolicyType ? declarationType : undefined;
}

function getObjectLiteralInitializer({
	declaration,
}: {
	declaration: ts.VariableDeclaration;
}): ts.ObjectLiteralExpression | undefined {
	const initializer = declaration.initializer;
	if (!(initializer && ts.isObjectLiteralExpression(initializer))) {
		return undefined;
	}

	return initializer;
}

function buildDiscoveredPolicy({
	declarationName,
	typeNode,
	objectLiteral,
	sourceFile,
	relativeFilePath,
	isExported,
}: {
	declarationName: string;
	typeNode: ts.TypeReferenceNode;
	objectLiteral: ts.ObjectLiteralExpression;
	sourceFile: ts.SourceFile;
	relativeFilePath: string;
	isExported: boolean;
}): DiscoveredCachePolicy {
	const nameExpression = getObjectPropertyInitializer({
		objectLiteral,
		propertyName: "name",
	});
	const ttlExpression = getObjectPropertyInitializer({
		objectLiteral,
		propertyName: "ttlSeconds",
	});
	const schemaExpression = getObjectPropertyInitializer({
		objectLiteral,
		propertyName: "schema",
	});
	const buildKeyProperty = getObjectProperty({
		objectLiteral,
		propertyName: "buildKey",
	});
	const shouldCacheProperty = getObjectProperty({
		objectLiteral,
		propertyName: "shouldCache",
	});
	const [paramsTypeExpression, valueTypeExpression] =
		getCachePolicyTypeArgumentExpressions({ typeNode, sourceFile });

	const policyNameExpression =
		toCompactExpressionText({ node: nameExpression, sourceFile }) || "unknown";
	return {
		moduleName: inferModuleName({ relativeFilePath }),
		variableName: declarationName,
		policyName:
			getStringLiteralText({ node: nameExpression }) ?? policyNameExpression,
		policyNameExpression,
		ttlExpression:
			toCompactExpressionText({ node: ttlExpression, sourceFile }) || "unknown",
		ttlSeconds: getNumericLiteralValue({ node: ttlExpression }),
		hasShouldCache: shouldCacheProperty !== undefined,
		buildKeyExpression:
			toCompactPropertyText({ node: buildKeyProperty, sourceFile }) ||
			"unknown",
		schemaExpression:
			toCompactExpressionText({ node: schemaExpression, sourceFile }) ||
			"unknown",
		paramsTypeExpression,
		valueTypeExpression,
		filePath: relativeFilePath,
		isExported,
	};
}

function parseSingleArgument({
	argument,
	argv,
	index,
	cwdPath,
	state,
}: {
	argument: string;
	argv: string[];
	index: number;
	cwdPath: string;
	state: CliParserState;
}): ParseSingleArgumentResult {
	if (argument === "--help") {
		return {
			type: "result",
			result: { type: "help" },
		};
	}

	if (argument === "--include-tests") {
		return {
			type: "next",
			nextIndex: index + 1,
			state: { ...state, includeTests: true },
		};
	}

	if (argument === "--json") {
		return {
			type: "next",
			nextIndex: index + 1,
			state: { ...state, json: true },
		};
	}

	if (argument === "--root") {
		return parseRootArgument({ argv, index, cwdPath, state });
	}

	return {
		type: "result",
		result: {
			type: "error",
			message: `Unknown argument: ${argument}`,
		},
	};
}

function parseRootArgument({
	argv,
	index,
	cwdPath,
	state,
}: {
	argv: string[];
	index: number;
	cwdPath: string;
	state: CliParserState;
}): ParseSingleArgumentResult {
	const rootValue = argv[index + 1];
	if (!rootValue) {
		return {
			type: "result",
			result: {
				type: "error",
				message: "Missing value for --root",
			},
		};
	}

	return {
		type: "next",
		nextIndex: index + 2,
		state: {
			...state,
			rootDir: resolve(cwdPath, rootValue),
		},
	};
}

async function collectTypeScriptFiles({
	directoryPath,
	rootDir,
	includeTests,
}: CollectTypeScriptFilesOptions): Promise<string[]> {
	const entries: DirectoryEntry[] = await readdir(directoryPath, {
		withFileTypes: true,
	});
	const directories = collectNestedDirectories({
		entries,
		directoryPath,
		rootDir,
		includeTests,
	});
	const files = collectFilesInDirectory({
		entries,
		directoryPath,
		includeTests,
	});

	for (const nestedDirectory of directories) {
		files.push(
			...(await collectTypeScriptFiles({
				directoryPath: nestedDirectory,
				rootDir,
				includeTests,
			})),
		);
	}

	return files;
}

function collectNestedDirectories({
	entries,
	directoryPath,
	rootDir,
	includeTests,
}: {
	entries: readonly DirectoryEntry[];
	directoryPath: string;
	rootDir: string;
	includeTests: boolean;
}): string[] {
	const directories: string[] = [];

	for (const entry of entries) {
		if (!entry.isDirectory()) {
			continue;
		}

		const entryPath = resolve(directoryPath, entry.name);
		if (
			shouldSkipDirectory({
				directoryName: entry.name,
				entryPath,
				rootDir,
				includeTests,
			})
		) {
			continue;
		}

		directories.push(entryPath);
	}

	return directories;
}

function collectFilesInDirectory({
	entries,
	directoryPath,
	includeTests,
}: {
	entries: readonly DirectoryEntry[];
	directoryPath: string;
	includeTests: boolean;
}): string[] {
	const files: string[] = [];

	for (const entry of entries) {
		if (!entry.isFile()) {
			continue;
		}

		if (!shouldIncludeTypeScriptFile({ fileName: entry.name, includeTests })) {
			continue;
		}

		files.push(resolve(directoryPath, entry.name));
	}

	return files;
}

function shouldIncludeTypeScriptFile({
	fileName,
	includeTests,
}: {
	fileName: string;
	includeTests: boolean;
}): boolean {
	if (!fileName.endsWith(TYPESCRIPT_FILE_SUFFIX)) {
		return false;
	}

	if (fileName.endsWith(TYPE_DEFINITION_FILE_SUFFIX)) {
		return false;
	}

	if (!includeTests && looksLikeTestFile({ fileName })) {
		return false;
	}

	return true;
}

function collectCachePolicyTypeNames({
	sourceFile,
}: {
	sourceFile: ts.SourceFile;
}): ReadonlySet<string> {
	const typeNames = new Set<string>();
	const importDeclarations = sourceFile.statements.filter(
		ts.isImportDeclaration,
	);

	for (const importDeclaration of importDeclarations) {
		const names = getCachePolicyTypeNamesFromImport({ importDeclaration });
		for (const name of names) {
			typeNames.add(name);
		}
	}

	return typeNames;
}

function getCachePolicyTypeNamesFromImport({
	importDeclaration,
}: {
	importDeclaration: ts.ImportDeclaration;
}): string[] {
	if (!ts.isStringLiteral(importDeclaration.moduleSpecifier)) {
		return [];
	}

	if (!importDeclaration.moduleSpecifier.text.includes("cache-policy")) {
		return [];
	}

	const namedBindings = importDeclaration.importClause?.namedBindings;
	if (!(namedBindings && ts.isNamedImports(namedBindings))) {
		return [];
	}

	const names: string[] = [];
	for (const element of namedBindings.elements) {
		if (!isCachePolicyImportElement({ element })) {
			continue;
		}

		names.push(element.name.text);
	}

	return names;
}

function isCachePolicyImportElement({
	element,
}: {
	element: ts.ImportSpecifier;
}): boolean {
	const importedName = element.propertyName
		? element.propertyName.text
		: element.name.text;
	return importedName === "CachePolicy";
}

function hasExportModifier({ statement }: { statement: ts.VariableStatement }) {
	return (
		statement.modifiers?.some(
			(modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
		) ?? false
	);
}

function getTypeReferenceName({
	typeNode,
}: {
	typeNode: ts.TypeReferenceNode;
}) {
	return ts.isIdentifier(typeNode.typeName)
		? typeNode.typeName.text
		: undefined;
}

function inferModuleName({ relativeFilePath }: { relativeFilePath: string }) {
	const segments = relativeFilePath.split("/");
	const modulesIndex = segments.indexOf("modules");
	if (modulesIndex === -1) {
		return "other";
	}

	return segments[modulesIndex + 1] || "other";
}

function getObjectPropertyInitializer({
	objectLiteral,
	propertyName,
}: {
	objectLiteral: ts.ObjectLiteralExpression;
	propertyName: string;
}): ts.Expression | undefined {
	const property = getObjectProperty({ objectLiteral, propertyName });
	if (!property) {
		return undefined;
	}

	if (ts.isPropertyAssignment(property)) {
		return property.initializer;
	}

	return ts.isShorthandPropertyAssignment(property) ? property.name : undefined;
}

function getObjectProperty({
	objectLiteral,
	propertyName,
}: {
	objectLiteral: ts.ObjectLiteralExpression;
	propertyName: string;
}): ts.ObjectLiteralElementLike | undefined {
	for (const property of objectLiteral.properties) {
		if (!isTargetProperty({ property, propertyName })) {
			continue;
		}

		if (isSupportedObjectProperty({ property })) {
			return property;
		}
	}

	return undefined;
}

function isTargetProperty({
	property,
	propertyName,
}: {
	property: ts.ObjectLiteralElementLike;
	propertyName: string;
}): boolean {
	const name = getPropertyNameText({ nameNode: property.name });
	return name === propertyName;
}

function isSupportedObjectProperty({
	property,
}: {
	property: ts.ObjectLiteralElementLike;
}): boolean {
	return (
		ts.isPropertyAssignment(property) ||
		ts.isShorthandPropertyAssignment(property) ||
		ts.isMethodDeclaration(property)
	);
}

function getPropertyNameText({
	nameNode,
}: {
	nameNode: ts.PropertyName | undefined;
}) {
	if (!nameNode) {
		return undefined;
	}

	if (
		ts.isIdentifier(nameNode) ||
		ts.isStringLiteral(nameNode) ||
		ts.isNumericLiteral(nameNode)
	) {
		return nameNode.text;
	}

	return undefined;
}

function getStringLiteralText({ node }: { node: ts.Expression | undefined }) {
	return node && ts.isStringLiteralLike(node) ? node.text : undefined;
}

function getNumericLiteralValue({
	node,
}: {
	node: ts.Expression | undefined;
}): number | undefined {
	if (!node) {
		return undefined;
	}

	if (ts.isNumericLiteral(node)) {
		return Number(node.text);
	}

	if (
		ts.isPrefixUnaryExpression(node) &&
		node.operator === ts.SyntaxKind.MinusToken &&
		ts.isNumericLiteral(node.operand)
	) {
		return -Number(node.operand.text);
	}

	return undefined;
}

function toCompactExpressionText({
	node,
	sourceFile,
}: {
	node: ts.Expression | undefined;
	sourceFile: ts.SourceFile;
}) {
	return node ? compactText({ text: node.getText(sourceFile) }) : undefined;
}

function toCompactPropertyText({
	node,
	sourceFile,
}: {
	node: ts.ObjectLiteralElementLike | undefined;
	sourceFile: ts.SourceFile;
}) {
	if (!node) {
		return undefined;
	}

	if (ts.isPropertyAssignment(node)) {
		return compactText({ text: node.initializer.getText(sourceFile) });
	}

	if (ts.isShorthandPropertyAssignment(node)) {
		return compactText({ text: node.name.getText(sourceFile) });
	}

	return ts.isMethodDeclaration(node)
		? compactText({ text: node.getText(sourceFile) })
		: undefined;
}

function getCachePolicyTypeArgumentExpressions({
	typeNode,
	sourceFile,
}: {
	typeNode: ts.TypeReferenceNode;
	sourceFile: ts.SourceFile;
}): [string, string] {
	const paramsText = getTypeArgumentText({
		typeArgument: typeNode.typeArguments?.[0],
		sourceFile,
	});
	const valueText = getTypeArgumentText({
		typeArgument: typeNode.typeArguments?.[1],
		sourceFile,
	});
	return [paramsText, valueText];
}

function getTypeArgumentText({
	typeArgument,
	sourceFile,
}: {
	typeArgument: ts.TypeNode | undefined;
	sourceFile: ts.SourceFile;
}) {
	return typeArgument
		? compactText({ text: typeArgument.getText(sourceFile) })
		: "unknown";
}

function buildModuleSummaryLines({
	result,
}: {
	result: DiscoverCachePoliciesResult;
}): string[] {
	const moduleCounts = new Map<string, number>();
	for (const policy of result.policies) {
		const existingCount = moduleCounts.get(policy.moduleName) ?? 0;
		moduleCounts.set(policy.moduleName, existingCount + 1);
	}

	if (moduleCounts.size === 0) {
		return ["- none"];
	}

	return Array.from(moduleCounts.entries())
		.sort((left, right) => left[0].localeCompare(right[0]))
		.map(([moduleName, count]) => `- ${moduleName}: ${count}`);
}

function buildPolicyDetailsLines({
	result,
}: {
	result: DiscoverCachePoliciesResult;
}): string[] {
	if (result.policies.length === 0) {
		return ["No cache policies found."];
	}

	const columns: TableColumn[] = [
		{ key: "module", header: "Module", maxWidth: 20 },
		{ key: "export", header: "Export", maxWidth: 30 },
		{ key: "name", header: "Name", maxWidth: 36 },
		{ key: "ttl", header: "TTL", maxWidth: 32 },
		{ key: "shouldCache", header: "Should Cache", maxWidth: 12 },
		{ key: "buildKey", header: "Build Key", maxWidth: 72 },
	];
	const rows = result.policies.map((policy) => toPolicyTableRow({ policy }));
	const widths = calculateColumnWidths({ columns, rows });
	const border = buildTableBorder({ widths });
	const lines = [
		border,
		buildTableDataRow({ values: getHeaders({ columns }), widths }),
		border,
	];

	for (const row of rows) {
		lines.push(
			buildTableDataRow({ values: getRowValues({ columns, row }), widths }),
		);
	}

	lines.push(border);
	return lines;
}

interface PolicyTableRow {
	module: string;
	export: string;
	name: string;
	ttl: string;
	shouldCache: string;
	buildKey: string;
}

interface TableColumn {
	key: keyof PolicyTableRow;
	header: string;
	maxWidth: number;
}

function toPolicyTableRow({
	policy,
}: {
	policy: DiscoveredCachePolicy;
}): PolicyTableRow {
	const ttlText =
		typeof policy.ttlSeconds === "number"
			? String(policy.ttlSeconds)
			: policy.ttlExpression;
	return {
		module: policy.moduleName,
		export: policy.variableName,
		name: policy.policyName,
		ttl: ttlText,
		shouldCache: policy.hasShouldCache ? "yes" : "no",
		buildKey: policy.buildKeyExpression,
	};
}

function calculateColumnWidths({
	columns,
	rows,
}: {
	columns: TableColumn[];
	rows: PolicyTableRow[];
}): number[] {
	return columns.map((column) => {
		const maxCellLength = Math.max(
			column.header.length,
			...rows.map(
				(row) =>
					truncateText({
						text: row[column.key],
						maxLength: column.maxWidth,
					}).length,
			),
		);
		return Math.min(maxCellLength, column.maxWidth);
	});
}

function buildTableBorder({ widths }: { widths: number[] }): string {
	const segments = widths.map((width) => "-".repeat(width + 2));
	return `+${segments.join("+")}+`;
}

function buildTableDataRow({
	values,
	widths,
}: {
	values: string[];
	widths: number[];
}): string {
	const cells = values.map((value, index) => {
		const width = widths[index];
		const text = width
			? truncateText({ text: value, maxLength: width })
			: value;
		return ` ${text.padEnd(width ?? text.length)} `;
	});
	return `|${cells.join("|")}|`;
}

function getHeaders({ columns }: { columns: TableColumn[] }): string[] {
	return columns.map((column) => column.header);
}

function getRowValues({
	columns,
	row,
}: {
	columns: TableColumn[];
	row: PolicyTableRow;
}): string[] {
	return columns.map((column) => row[column.key]);
}

function truncateText({
	text,
	maxLength,
}: {
	text: string;
	maxLength: number;
}) {
	if (text.length <= maxLength) {
		return text;
	}

	return `${text.slice(0, maxLength - 3)}...`;
}

function shouldSkipDirectory({
	directoryName,
	entryPath,
	rootDir,
	includeTests,
}: {
	directoryName: string;
	entryPath: string;
	rootDir: string;
	includeTests: boolean;
}) {
	if (EXCLUDED_DIRECTORY_NAMES.has(directoryName)) {
		return true;
	}

	if (includeTests) {
		return false;
	}

	if (TEST_DIRECTORY_NAMES.has(directoryName)) {
		return true;
	}

	const normalizedRelativePath = toPosixPath(relative(rootDir, entryPath));
	if (normalizedRelativePath.endsWith("/tests")) {
		return true;
	}

	return normalizedRelativePath.includes("/tests/");
}

function looksLikeTestFile({ fileName }: { fileName: string }) {
	return fileName.endsWith(".test.ts") || fileName.endsWith(".spec.ts");
}

function compactText({ text }: { text: string }) {
	return text.replace(/\s+/g, " ").trim();
}

function toPosixPath(pathValue: string) {
	return pathValue.replaceAll("\\", "/");
}

const currentScriptPath = resolve(fileURLToPath(import.meta.url));
const invokedScriptPath = process.argv[1] ? resolve(process.argv[1]) : "";

if (invokedScriptPath === currentScriptPath) {
	runDiscoverCachePoliciesCli({
		argv: process.argv.slice(2),
		cwdPath: cwd(),
	})
		.then((exitCode) => {
			process.exitCode = exitCode;
		})
		.catch((error: unknown) => {
			stderr.write(`Unexpected failure: ${toErrorMessage({ error })}\n`);
			process.exitCode = 1;
		});
}

function toErrorMessage({ error }: { error: unknown }): string {
	if (error instanceof Error) {
		return error.message;
	}

	return String(error);
}
