import { existsSync } from "node:fs";
import { join } from "node:path";

const PUSHOVER_API_URL = "https://api.pushover.net/1/messages.json";

interface PushoverCredentials {
	token: string;
	user: string;
}

function getValidatedCredentials(): PushoverCredentials | null {
	const token = process.env["PUSHOVER_API_TOKEN"];
	const user = process.env["PUSHOVER_USER_KEY"];
	const branch = process.env["VERCEL_GIT_COMMIT_REF"];

	if (!(token && user)) {
		console.log("Postbuild: Pushover credentials not configured, skipping.");
		return null;
	}

	if (branch !== "main") {
		console.log(
			`Postbuild: Branch is "${branch ?? "undefined"}", not "main". Skipping.`,
		);
		return null;
	}

	return { token, user };
}

function determineBuildSuccess(): boolean {
	const buildIdPath = join(process.cwd(), ".next", "BUILD_ID");
	return existsSync(buildIdPath);
}

async function sendPushoverNotification(
	token: string,
	user: string,
	title: string,
	message: string,
): Promise<void> {
	const body = new URLSearchParams({
		token,
		user,
		title,
		message,
	});

	const response = await fetch(PUSHOVER_API_URL, {
		method: "POST",
		headers: {
			"Content-Type": "application/x-www-form-urlencoded",
		},
		body: body.toString(),
	});

	if (!response.ok) {
		const errorText = await response.text();
		throw new Error(`Pushover API error: ${response.status} - ${errorText}`);
	}

	console.log("Postbuild: Pushover notification sent successfully.");
}

async function main(): Promise<void> {
	const credentials = getValidatedCredentials();
	if (!credentials) {
		return;
	}

	const commitMessage =
		process.env["VERCEL_GIT_COMMIT_MESSAGE"] ?? "No commit message";

	const buildSuccess = determineBuildSuccess();
	const title = buildSuccess ? "Build Succeeded" : "Build Failed";

	await sendPushoverNotification(
		credentials.token,
		credentials.user,
		title,
		commitMessage,
	);
}

main().catch((error) => {
	const message = error instanceof Error ? error.message : String(error);
	console.error(`Postbuild notification failed: ${message}`);
	// Don't exit with error code - we don't want notification failure to fail the build
});
