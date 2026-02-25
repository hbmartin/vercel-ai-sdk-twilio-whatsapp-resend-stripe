import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
	discoverCryptography,
	formatGateSummary,
	parseAllowlist,
	parseCliArguments,
	runDiscoveryGate,
} from "@/scripts/discover-cryptography";

describe("parseCliArguments", () => {
	it("parses defaults", () => {
		const result = parseCliArguments({ argv: [], cwdPath: "/workspace" });

		expect(result).toEqual({
			type: "run",
			options: {
				rootDir: "/workspace",
				allowlistPath:
					"/workspace/docs/security/cryptography-discovery-allowlist.txt",
				includeTests: false,
				json: false,
			},
		});
	});

	it("parses explicit flags", () => {
		const result = parseCliArguments({
			argv: [
				"--root",
				"fixtures/repo",
				"--allowlist",
				"fixtures/allowlist.txt",
				"--include-tests",
				"--json",
			],
			cwdPath: "/workspace",
		});

		expect(result).toEqual({
			type: "run",
			options: {
				rootDir: "/workspace/fixtures/repo",
				allowlistPath: "/workspace/fixtures/allowlist.txt",
				includeTests: true,
				json: true,
			},
		});
	});

	it("returns an error for unknown arguments", () => {
		const result = parseCliArguments({
			argv: ["--nope"],
			cwdPath: "/workspace",
		});

		expect(result).toEqual({
			type: "error",
			message: "Unknown argument: --nope",
		});
	});
});

describe("parseAllowlist", () => {
	it("parses valid entries and ignores comments", () => {
		const entries = parseAllowlist(
			[
				"# comment",
				"node-create-hmac|modules/kernel/transport/csrf.ts",
				"",
				"bcrypt-ts|modules/users/infrastructure/password-hasher-bcrypt.ts",
			].join("\n"),
		);

		expect(Array.from(entries).sort()).toEqual([
			"bcrypt-ts|modules/users/infrastructure/password-hasher-bcrypt.ts",
			"node-create-hmac|modules/kernel/transport/csrf.ts",
		]);
	});
});

describe("discoverCryptography", () => {
	it("finds cryptography primitives and excludes tests by default", async () => {
		const result = await withTempWorkspace(
			[
				{
					path: "modules/users/infrastructure/password-hasher-bcrypt.ts",
					content: 'import { hash } from "bcrypt-ts";',
				},
				{
					path: "tests/modules/users/password-hasher-bcrypt.test.ts",
					content: 'import { hash } from "bcrypt-ts";',
				},
			],
			async (workspacePath) =>
				discoverCryptography({ rootDir: workspacePath, includeTests: false }),
		);

		expect(result.scannedFiles).toBe(1);
		expect(result.findings).toHaveLength(1);
		expect(result.findings[0]).toMatchObject({
			patternId: "bcrypt-ts",
			filePath: "modules/users/infrastructure/password-hasher-bcrypt.ts",
		});
	});
});

describe("runDiscoveryGate", () => {
	it("returns disallowed findings that are missing from the allowlist", async () => {
		const result = await withTempWorkspace(
			[
				{
					path: "modules/users/infrastructure/password-hasher-bcrypt.ts",
					content: 'import { hash } from "bcrypt-ts";',
				},
				{
					path: "docs/security/allowlist.txt",
					content: "node-create-hmac|modules/kernel/transport/csrf.ts",
				},
			],
			async (workspacePath) =>
				runDiscoveryGate({
					rootDir: workspacePath,
					allowlistPath: resolve(workspacePath, "docs/security/allowlist.txt"),
				}),
		);

		expect(result.discovery.findings).toHaveLength(1);
		expect(result.disallowedFindings).toHaveLength(1);
		expect(result.disallowedFindings[0]?.patternId).toBe("bcrypt-ts");
	});

	it("formats summary output", async () => {
		const result = await withTempWorkspace(
			[
				{
					path: "modules/kernel/transport/csrf.ts",
					content: 'createHmac("sha256", secret);',
				},
				{
					path: "docs/security/allowlist.txt",
					content: "node-create-hmac|modules/kernel/transport/csrf.ts",
				},
			],
			async (workspacePath) =>
				runDiscoveryGate({
					rootDir: workspacePath,
					allowlistPath: resolve(workspacePath, "docs/security/allowlist.txt"),
				}),
		);

		const output = formatGateSummary(result);

		expect(output).toContain("Cryptography discovery summary");
		expect(output).toContain("Disallowed findings: 0");
	});
});

async function withTempWorkspace<T>(
	files: Array<{ path: string; content: string }>,
	run: (workspacePath: string) => Promise<T>,
): Promise<T> {
	const workspacePath = await mkdtemp(resolve(tmpdir(), "discover-crypto-"));

	try {
		for (const file of files) {
			const absolutePath = resolve(workspacePath, file.path);
			await mkdir(dirname(absolutePath), { recursive: true });
			await writeFile(absolutePath, file.content, "utf8");
		}

		return await run(workspacePath);
	} finally {
		await rm(workspacePath, { recursive: true, force: true });
	}
}
