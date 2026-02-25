#!/usr/bin/env tsx

import fs from "node:fs";

const SONAR_URL = "https://sonarcloud.io";
const SEVERITIES = ["BLOCKER", "CRITICAL", "MAJOR", "MINOR", "INFO"] as const;
type Severity = (typeof SEVERITIES)[number];

const TOKEN = process.env["SONAR_TOKEN"];
const PROJECT_KEY = process.env["SONAR_PROJECT_KEY"];

if (!TOKEN) {
	console.error("Missing SONAR_TOKEN");
	process.exit(1);
}

if (!PROJECT_KEY) {
	throw new Error("Missing SONAR_PROJECT_KEY");
}
const projectKey: string = PROJECT_KEY;

const minLevelArgIdx = process.argv.indexOf("--min-level");
const rawMinLevel =
	minLevelArgIdx !== -1 ? process.argv[minLevelArgIdx + 1] : "MINOR";
const minLevel = SEVERITIES.find((s) => s === rawMinLevel);
if (!minLevel) {
	throw new Error(
		`Invalid --min-level: ${rawMinLevel}. Valid values: ${SEVERITIES.join(", ")}`,
	);
}

const activeSeverities = SEVERITIES.slice(0, SEVERITIES.indexOf(minLevel) + 1);

interface Issue {
	key: string;
	rule: string;
	severity: Severity;
	type: string;
	component: string;
	line?: number;
	message: string;
	creationDate: string;
	effort?: string;
	tags?: string[];
}

async function fetchIssues(): Promise<Issue[]> {
	const pageSize = 500;
	let page = 1;
	let total = 0;
	const allIssues: Issue[] = [];

	do {
		const url = new URL("/api/issues/search", SONAR_URL);
		url.searchParams.set("componentKeys", projectKey);
		url.searchParams.set("branch", "main");
		url.searchParams.set("resolved", "false");
		url.searchParams.set("severities", activeSeverities.join(","));
		url.searchParams.set("ps", pageSize.toString());
		url.searchParams.set("p", page.toString());

		const res = await fetch(url.toString(), {
			headers: {
				Authorization: `Basic ${Buffer.from(`${TOKEN}:`).toString("base64")}`,
			},
		});

		if (!res.ok) {
			const text = await res.text();
			throw new Error(`API error: ${res.status} ${text}`);
		}

		const data = await res.json();

		total = data.total;
		allIssues.push(...data.issues);

		console.log(`Fetched page ${page} (${allIssues.length}/${total})`);

		page++;
	} while (allIssues.length < total);

	return allIssues;
}

function writeJSON(issues: Issue[]) {
	fs.writeFileSync("open-issues.json", JSON.stringify(issues, null, 2));
}

function printSummary(issues: Issue[]) {
	const severityCount: Record<string, number> = {};
	const typeCount: Record<string, number> = {};

	for (const issue of issues) {
		severityCount[issue.severity] = (severityCount[issue.severity] ?? 0) + 1;

		typeCount[issue.type] = (typeCount[issue.type] ?? 0) + 1;
	}

	console.log("\n=== SUMMARY ===");
	console.log("Total open issues:", issues.length);

	console.log("\nBy Severity:");
	console.table(severityCount);

	console.log("\nBy Type:");
	console.table(typeCount);
}

(async () => {
	try {
		const issues = await fetchIssues();
		writeJSON(issues);
		printSummary(issues);

		console.log("\nFiles written:");
		console.log(" - open-issues.json");
	} catch (err) {
		console.error(err);
		process.exit(1);
	}
})();
