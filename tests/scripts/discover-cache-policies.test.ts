import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
	discoverCachePolicies,
	extractCachePoliciesFromSource,
	formatCachePolicySummary,
	parseCliArguments,
} from "@/scripts/discover-cache-policies";

const CACHE_POLICY_IMPORT =
	'import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";';
const DOLLAR_SIGN = "$";
const PARAMS_ID_PLACEHOLDER = `${DOLLAR_SIGN}{params.id}`;
const PARAMS_KEY_PLACEHOLDER = `${DOLLAR_SIGN}{params.key}`;
const PARAMS_EMAIL_PLACEHOLDER = `${DOLLAR_SIGN}{params.email}`;

describe("parseCliArguments", () => {
	it("parses defaults", () => {
		const result = parseCliArguments({ argv: [], cwdPath: "/workspace" });

		expect(result).toEqual({
			type: "run",
			options: {
				rootDir: "/workspace",
				includeTests: false,
				json: false,
			},
		});
	});

	it("parses explicit flags", () => {
		const result = parseCliArguments({
			argv: ["--include-tests", "--json", "--root", "fixtures/repo"],
			cwdPath: "/workspace",
		});

		expect(result).toEqual({
			type: "run",
			options: {
				rootDir: "/workspace/fixtures/repo",
				includeTests: true,
				json: true,
			},
		});
	});

	it("returns an error for unknown arguments", () => {
		const result = parseCliArguments({
			argv: ["--wat"],
			cwdPath: "/workspace",
		});

		expect(result).toEqual({
			type: "error",
			message: "Unknown argument: --wat",
		});
	});

	it("returns an error when --root is missing a value", () => {
		const result = parseCliArguments({
			argv: ["--root"],
			cwdPath: "/workspace",
		});

		expect(result).toEqual({
			type: "error",
			message: "Missing value for --root",
		});
	});
});

describe("extractCachePoliciesFromSource", () => {
	it("extracts cache policies with aliased type imports", () => {
		const sourceText = [
			'import type { CachePolicy as Policy } from "@/modules/kernel/application/ports/cache-policy";',
			"",
			"export const userByIdPolicy: Policy<{ id: string }, string> = {",
			'  name: "users.by_id",',
			"  ttlSeconds: 60,",
			`  buildKey: (params) => \`users:${PARAMS_ID_PLACEHOLDER}\`,`,
			"  schema: userSchema,",
			"  shouldCache: (value) => value !== null,",
			"};",
		].join("\n");

		const policies = extractCachePoliciesFromSource({
			sourceText,
			filePath: "/repo/modules/users/application/cache/user-cache-policy.ts",
			relativeFilePath: "modules/users/application/cache/user-cache-policy.ts",
		});

		expect(policies).toHaveLength(1);
		expect(policies[0]).toMatchObject({
			moduleName: "users",
			variableName: "userByIdPolicy",
			policyName: "users.by_id",
			ttlSeconds: 60,
			hasShouldCache: true,
			isExported: true,
		});
	});

	it("captures ttl expressions when ttl is not a literal number", () => {
		const sourceText = [
			CACHE_POLICY_IMPORT,
			"const TTL_SECONDS = 120;",
			"const schemaValue = valueSchema;",
			"const policy: CachePolicy<{ key: string }, string> = {",
			'  name: "users.by_key",',
			"  ttlSeconds: TTL_SECONDS * 2,",
			`  buildKey(params) { return \`users:${PARAMS_KEY_PLACEHOLDER}\`; },`,
			"  schema: schemaValue,",
			"};",
		].join("\n");

		const [policy] = extractCachePoliciesFromSource({
			sourceText,
			filePath: "/repo/modules/users/application/cache/user-cache-policy.ts",
			relativeFilePath: "modules/users/application/cache/user-cache-policy.ts",
		});

		expect(policy).toMatchObject({
			policyName: "users.by_key",
			ttlSeconds: undefined,
			ttlExpression: "TTL_SECONDS * 2",
			hasShouldCache: false,
			buildKeyExpression: `buildKey(params) { return \`users:${PARAMS_KEY_PLACEHOLDER}\`; }`,
		});
	});

	it("ignores non-cache-policy declarations", () => {
		const sourceText = [
			CACHE_POLICY_IMPORT,
			'const notCachePolicy: Record<string, string> = { key: "value" };',
			"const dynamic: CachePolicy<{ id: string }, string> = createPolicy();",
		].join("\n");

		const policies = extractCachePoliciesFromSource({
			sourceText,
			filePath: "/repo/modules/users/application/cache/user-cache-policy.ts",
			relativeFilePath: "modules/users/application/cache/user-cache-policy.ts",
		});

		expect(policies).toEqual([]);
	});
});

describe("discoverCachePolicies", () => {
	it("discovers production cache policies and excludes tests by default", async () => {
		const result = await withTempWorkspace(
			[
				{
					path: "modules/users/application/cache/user-cache-policy.ts",
					content: [
						CACHE_POLICY_IMPORT,
						"export const userPolicy: CachePolicy<{ id: string }, string> = {",
						'  name: "users.by_id",',
						"  ttlSeconds: 300,",
						`  buildKey: (params) => \`users:${PARAMS_ID_PLACEHOLDER}\`,`,
						"  schema: userSchema,",
						"};",
					].join("\n"),
				},
				{
					path: "tests/modules/users/cache-policy.test.ts",
					content: [
						CACHE_POLICY_IMPORT,
						"export const testPolicy: CachePolicy<{ id: string }, string> = {",
						'  name: "test.policy",',
						"  ttlSeconds: 1,",
						"  buildKey: (params) => params.id,",
						"  schema: testSchema,",
						"};",
					].join("\n"),
				},
			],
			async (workspacePath) =>
				discoverCachePolicies({ rootDir: workspacePath }),
		);

		expect(result.policies).toHaveLength(1);
		expect(result.policies[0]?.policyName).toBe("users.by_id");
	});

	it("includes test policies when includeTests is true", async () => {
		const result = await withTempWorkspace(
			[
				{
					path: "modules/users/application/cache/user-cache-policy.ts",
					content: [
						CACHE_POLICY_IMPORT,
						"export const userPolicy: CachePolicy<{ id: string }, string> = {",
						'  name: "users.by_id",',
						"  ttlSeconds: 300,",
						`  buildKey: (params) => \`users:${PARAMS_ID_PLACEHOLDER}\`,`,
						"  schema: userSchema,",
						"};",
					].join("\n"),
				},
				{
					path: "tests/modules/users/cache-policy.test.ts",
					content: [
						CACHE_POLICY_IMPORT,
						"export const testPolicy: CachePolicy<{ id: string }, string> = {",
						'  name: "test.policy",',
						"  ttlSeconds: 1,",
						"  buildKey: (params) => params.id,",
						"  schema: testSchema,",
						"};",
					].join("\n"),
				},
			],
			async (workspacePath) =>
				discoverCachePolicies({ rootDir: workspacePath, includeTests: true }),
		);

		expect(result.policies).toHaveLength(2);
		expect(result.policies.map((policy) => policy.policyName).sort()).toEqual([
			"test.policy",
			"users.by_id",
		]);
	});
});

describe("formatCachePolicySummary", () => {
	it("prints a readable summary table", () => {
		const summary = formatCachePolicySummary({
			result: {
				rootDir: "/workspace",
				scannedFiles: 5,
				policies: [
					{
						moduleName: "users",
						variableName: "userByEmailCachePolicy",
						policyName: "users.by_email",
						policyNameExpression: '"users.by_email"',
						ttlExpression: "300",
						ttlSeconds: 300,
						hasShouldCache: true,
						buildKeyExpression: `(params) => \`users:email:${PARAMS_EMAIL_PLACEHOLDER}\``,
						schemaExpression: "userSchema",
						paramsTypeExpression: "UserByEmailCacheParams",
						valueTypeExpression: "User",
						filePath:
							"modules/users/application/cache/user-by-email-cache-policy.ts",
						isExported: true,
					},
				],
			},
		});

		expect(summary).toContain("Cache Policy Summary");
		expect(summary).toContain("Discovered cache policies: 1");
		expect(summary).toContain(
			"| Module | Export                 | Name           | TTL | Should Cache | Build Key",
		);
		expect(summary).toContain(
			"| users  | userByEmailCachePolicy | users.by_email | 300 | yes          |",
		);
		expect(summary).not.toContain(
			"modules/users/application/cache/user-by-email-cache-policy.ts",
		);

		const tableLines = summary
			.split("\n")
			.filter((line) => line.startsWith("|") || line.startsWith("+"));
		const lineLengths = new Set(tableLines.map((line) => line.length));
		expect(lineLengths.size).toBe(1);
	});
});

interface TempFile {
	path: string;
	content: string;
}

async function withTempWorkspace<TResult>(
	files: TempFile[],
	run: (workspacePath: string) => Promise<TResult>,
): Promise<TResult> {
	const workspacePath = await mkdtemp(
		resolve(tmpdir(), "cache-policy-discovery-"),
	);

	try {
		for (const file of files) {
			const destination = resolve(workspacePath, file.path);
			await mkdir(dirname(destination), { recursive: true });
			await writeFile(destination, file.content, "utf8");
		}

		return await run(workspacePath);
	} finally {
		await rm(workspacePath, { recursive: true, force: true });
	}
}
