import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

const MODULES_DIR = path.join(process.cwd(), "modules");
const COMPOSITION_DIR = path.join(process.cwd(), "app", "composition");

interface ImportViolation {
	file: string;
	importPath: string;
	rule: string;
}

function getModuleDirectories(dir: string): string[] {
	return fs
		.readdirSync(dir, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name);
}

function getAllTypeScriptFiles(dir: string): string[] {
	if (!fs.existsSync(dir)) {
		return [];
	}

	const files: string[] = [];
	const entries = fs.readdirSync(dir, { withFileTypes: true });

	for (const entry of entries) {
		const fullPath = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			files.push(...getAllTypeScriptFiles(fullPath));
		} else if (entry.isFile() && /\.tsx?$/.test(entry.name)) {
			files.push(fullPath);
		}
	}

	return files;
}

function extractImports(filePath: string): string[] {
	const content = fs.readFileSync(filePath, "utf-8");
	const imports: string[] = [];

	const importRegex =
		/(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;

	for (const match of content.matchAll(importRegex)) {
		imports.push(match[1]);
	}

	const dynamicImportRegex = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
	for (const match of content.matchAll(dynamicImportRegex)) {
		imports.push(match[1]);
	}

	return imports;
}

function isInfrastructureImport(importPath: string): boolean {
	return /\/infrastructure(\/|$)/.test(normalizePath(importPath));
}

function isTransportImport(importPath: string): boolean {
	return /\/transport(\/|$)/.test(normalizePath(importPath));
}

function normalizePath(p: string): string {
	return p.replace(/\\+/g, "/");
}

function getModuleName(filePath: string): string | null {
	const normalized = normalizePath(filePath);
	const match = /modules\/([^/]+)\//.exec(normalized);
	return match ? match[1] : null;
}

function isCrossModuleInfrastructureImport(
	importPath: string,
	sourceModule: string | null,
): boolean {
	if (!sourceModule) {
		return false;
	}
	const normalized = normalizePath(importPath);
	const match = /modules\/([^/]+)\/infrastructure/.exec(normalized);
	if (!match) {
		return false;
	}
	return match[1] !== sourceModule;
}

describe("Architecture Layer Boundaries", () => {
	describe("Domain layer", () => {
		it("should not import from infrastructure", () => {
			const violations: ImportViolation[] = [];

			const moduleNames = getModuleDirectories(MODULES_DIR);
			for (const moduleName of moduleNames) {
				const domainDir = path.join(MODULES_DIR, moduleName, "domain");
				const files = getAllTypeScriptFiles(domainDir);

				for (const file of files) {
					const imports = extractImports(file);
					for (const imp of imports) {
						if (isInfrastructureImport(imp)) {
							violations.push({
								file: path.relative(process.cwd(), file),
								importPath: imp,
								rule: "domain-no-infrastructure",
							});
						}
					}
				}
			}

			expect(violations).toEqual([]);
		});

		it("should not import from transport", () => {
			const violations: ImportViolation[] = [];

			const moduleNames = getModuleDirectories(MODULES_DIR);
			for (const moduleName of moduleNames) {
				const domainDir = path.join(MODULES_DIR, moduleName, "domain");
				const files = getAllTypeScriptFiles(domainDir);

				for (const file of files) {
					const imports = extractImports(file);
					for (const imp of imports) {
						if (isTransportImport(imp)) {
							violations.push({
								file: path.relative(process.cwd(), file),
								importPath: imp,
								rule: "domain-no-transport",
							});
						}
					}
				}
			}

			expect(violations).toEqual([]);
		});
	});

	describe("Application layer", () => {
		it("should not import from infrastructure", () => {
			const violations: ImportViolation[] = [];

			const moduleNames = getModuleDirectories(MODULES_DIR);
			for (const moduleName of moduleNames) {
				const appDir = path.join(MODULES_DIR, moduleName, "application");
				const files = getAllTypeScriptFiles(appDir);

				for (const file of files) {
					const imports = extractImports(file);
					for (const imp of imports) {
						if (isInfrastructureImport(imp)) {
							violations.push({
								file: path.relative(process.cwd(), file),
								importPath: imp,
								rule: "application-no-infrastructure",
							});
						}
					}
				}
			}

			expect(violations).toEqual([]);
		});

		it("should not import from transport", () => {
			const violations: ImportViolation[] = [];

			const moduleNames = getModuleDirectories(MODULES_DIR);
			for (const moduleName of moduleNames) {
				const appDir = path.join(MODULES_DIR, moduleName, "application");
				const files = getAllTypeScriptFiles(appDir);

				for (const file of files) {
					const imports = extractImports(file);
					for (const imp of imports) {
						if (isTransportImport(imp)) {
							violations.push({
								file: path.relative(process.cwd(), file),
								importPath: imp,
								rule: "application-no-transport",
							});
						}
					}
				}
			}

			expect(violations).toEqual([]);
		});
	});

	describe("Cross-module boundaries", () => {
		it("should not import infrastructure from other modules", () => {
			const violations: ImportViolation[] = [];

			const moduleNames = getModuleDirectories(MODULES_DIR);
			for (const moduleName of moduleNames) {
				const moduleDir = path.join(MODULES_DIR, moduleName);
				const files = getAllTypeScriptFiles(moduleDir);

				for (const file of files) {
					if (!normalizePath(file).includes("/infrastructure/")) {
						const sourceModule = getModuleName(file);
						const imports = extractImports(file);

						for (const imp of imports) {
							if (isCrossModuleInfrastructureImport(imp, sourceModule)) {
								violations.push({
									file: path.relative(process.cwd(), file),
									importPath: imp,
									rule: "no-cross-module-infrastructure",
								});
							}
						}
					}
				}
			}

			expect(violations).toEqual([]);
		});
	});

	describe("Composition root", () => {
		it("should exist and be the central wiring point", () => {
			expect(fs.existsSync(COMPOSITION_DIR)).toBe(true);

			const files = getAllTypeScriptFiles(COMPOSITION_DIR);
			expect(files.length).toBeGreaterThan(0);
		});

		it("is allowed to import from infrastructure", () => {
			const files = getAllTypeScriptFiles(COMPOSITION_DIR);
			let hasInfrastructureImport = false;

			for (const file of files) {
				const imports = extractImports(file);
				if (imports.some(isInfrastructureImport)) {
					hasInfrastructureImport = true;
					break;
				}
			}

			expect(hasInfrastructureImport).toBe(true);
		});
	});
});
