import { constants } from "node:fs";
import { access, appendFile, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { stderr, stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

export const ENV_FILE = ".env.local";
export const ENV_LINE_SPLIT_REGEX = /\r?\n/;
const ENV_VALUE_REGEX = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;
const ENV_NEEDS_QUOTES_REGEX = /[\s#]/;

interface EnvVarPrompt {
	key: string;
	label: string;
	description: string;
	required: boolean;
	example?: string | undefined;
}

interface EnvSection {
	title: string;
	vars: EnvVarPrompt[];
}

interface PromptResult {
	key: string;
	value: string;
}

const ENV_SECTIONS: EnvSection[] = [
	{
		title: "Core",
		vars: [
			{
				key: "POSTGRES_URL",
				label: "Postgres connection string",
				description: "Required for database access.",
				required: true,
				example: "postgres://user:password@host:5432/db",
			},
			{
				key: "AUTH_SECRET",
				label: "Auth secret",
				description: "Required for signing auth tokens.",
				required: true,
				example: "openssl rand -base64 32",
			},
			{
				key: "CSRF_HMAC_KEY",
				label: "CSRF HMAC key",
				description: "Required for CSRF token signing.",
				required: true,
				example: "openssl rand -base64 32",
			},
			{
				key: "TOTP_ENCRYPTION_KEY",
				label: "TOTP encryption key",
				description: "Required for encrypting TOTP secrets at rest.",
				required: true,
				example: "openssl rand -base64 32",
			},
			{
				key: "TOTP_ENCRYPTION_KEY_VERSION",
				label: "TOTP encryption key version",
				description: "Optional key version label (default: v1).",
				required: false,
				example: "v1",
			},
		],
	},
	{
		title: "Memberships (Stripe)",
		vars: [
			{
				key: "STRIPE_SECRET_KEY",
				label: "Stripe secret key",
				description: "Required for membership billing.",
				required: true,
			},
			{
				key: "STRIPE_WEBHOOK_SECRET",
				label: "Stripe webhook secret",
				description: "Required for Stripe webhooks.",
				required: true,
			},
			{
				key: "STRIPE_PUBLISHABLE_KEY",
				label: "Stripe publishable key",
				description: "Required for client-side Stripe flows.",
				required: true,
			},
			{
				key: "STRIPE_PRICE_ID_STANDARD",
				label: "Stripe price ID (Standard tier)",
				description: "Required for Standard tier pricing.",
				required: true,
			},
			{
				key: "STRIPE_PRICE_ID_PREMIUM",
				label: "Stripe price ID (Premium tier)",
				description: "Required for Premium tier pricing.",
				required: true,
			},
			{
				key: "MEMBERSHIP_TRIAL_DAYS",
				label: "Membership trial days",
				description: "Optional override (default is 30).",
				required: false,
			},
			{
				key: "MEMBERSHIP_INVITE_EXPIRY_DAYS",
				label: "Invite expiry days",
				description: "Optional override (default is 7).",
				required: false,
			},
			{
				key: "SEND_CHECKOUT_RECEIPT",
				label: "Send checkout welcome email",
				description:
					"Optional boolean (true/false). Defaults to false and controls welcome email sending after checkout.",
				required: false,
				example: "false",
			},
			{
				key: "WHATSAPP_QR_CODE_URL",
				label: "WhatsApp QR code URL",
				description: "Required QR code link shown on membership welcome page.",
				required: true,
			},
			{
				key: "WHATSAPP_REDIRECT_URL",
				label: "WhatsApp redirect URL",
				description:
					"Required link used by invite and welcome flows instead of generated wa.me URLs.",
				required: true,
			},
		],
	},
	{
		title: "WhatsApp (Twilio)",
		vars: [
			{
				key: "TWILIO_ACCOUNT_SID",
				label: "Twilio account SID",
				description: "Required for WhatsApp messaging.",
				required: true,
			},
			{
				key: "TWILIO_AUTH_TOKEN",
				label: "Twilio auth token",
				description: "Required for WhatsApp messaging.",
				required: true,
			},
			{
				key: "TWILIO_WHATSAPP_WEBHOOK_URL",
				label: "Twilio WhatsApp webhook URL",
				description:
					"Optional; derived from VERCEL_URL/VERCEL_PROJECT_PRODUCTION_URL if omitted.",
				required: false,
				example: "https://your-app.vercel.app/api/whatsapp",
			},
			{
				key: "TWILIO_WHATSAPP_STATUS_CALLBACK_URL",
				label: "Twilio WhatsApp status callback URL",
				description: "Optional; defaults to <webhook>/status if omitted.",
				required: false,
				example: "https://your-app.vercel.app/api/whatsapp/status",
			},
			{
				key: "TWILIO_MESSAGING_SERVICE_SID",
				label: "Twilio messaging service SID",
				description:
					"Required for WhatsApp sender configuration (use this or TWILIO_WHATSAPP_FROM).",
				required: false,
			},
			{
				key: "TWILIO_WHATSAPP_FROM",
				label: "Twilio WhatsApp sender number",
				description:
					"Required for WhatsApp sender configuration if messaging service SID is not set.",
				required: false,
				example: "+15551234567",
			},
			{
				key: "TWILIO_CONVERSATIONS_AGENT_IDENTITY",
				label: "Twilio conversations agent identity",
				description: "Optional; used for conversations integration.",
				required: false,
			},
			{
				key: "TWILIO_WHATSAPP_BUTTONS_CONTENT_SID",
				label: "Twilio WhatsApp buttons content SID",
				description: "Optional; used for interactive message buttons.",
				required: false,
			},
		],
	},
	{
		title: "Email (Resend)",
		vars: [
			{
				key: "RESEND_API_KEY",
				label: "Resend API key",
				description: "Required for sending emails.",
				required: true,
			},
			{
				key: "RESEND_EMAIL_FROM",
				label: "Resend from address",
				description: "Required for sending emails.",
				required: true,
				example: "Brand <hello@example.com>",
			},
			{
				key: "RESEND_WEBHOOK_SECRET",
				label: "Resend webhook signing secret",
				description: "Required for verifying /api/webhooks/resend signatures.",
				required: false,
				example: "whsec_xxxxxxxxxxxxx",
			},
			{
				key: "BRAND_IMAGE_URL",
				label: "Brand image URL",
				description: "Optional; shown in email templates.",
				required: false,
			},
			{
				key: "BRAND_HOMEPAGE_URL",
				label: "Brand homepage URL",
				description: "Optional; used in email templates.",
				required: false,
			},
			{
				key: "NEXT_PUBLIC_BRAND_HOMEPAGE_URL",
				label: "Public brand homepage URL",
				description: "Optional; used in invite and welcome screens.",
				required: false,
			},
			{
				key: "NEXT_PUBLIC_BRAND_NAME",
				label: "Public brand name",
				description: "Optional; used in public-facing UI.",
				required: false,
			},
		],
	},
	{
		title: "AI Providers",
		vars: [
			{
				key: "OPENAI_API_KEY",
				label: "OpenAI API key",
				description:
					"Required unless AI_GATEWAY_API_KEY or VERCEL_AI_API_KEY is set.",
				required: false,
			},
			{
				key: "ANTHROPIC_API_KEY",
				label: "Anthropic API key",
				description:
					"Required unless AI_GATEWAY_API_KEY or VERCEL_AI_API_KEY is set.",
				required: false,
			},
			{
				key: "AI_GATEWAY_API_KEY",
				label: "AI Gateway API key",
				description:
					"Optional; can be used as a fallback for OpenAI and Anthropic.",
				required: false,
			},
			{
				key: "VERCEL_AI_API_KEY",
				label: "Vercel AI Gateway API key",
				description:
					"Optional; can be used as a fallback for OpenAI and Anthropic.",
				required: false,
			},
			{
				key: "EDGE_CONFIG",
				label: "Vercel Edge Config connection string",
				description: "Optional; used for edge config features.",
				required: false,
			},
			{
				key: "AVATAR_NAME",
				label: "AI concierge name",
				description:
					"Optional; shown in onboarding prompts and invite emails (defaults to Agent).",
				required: false,
			},
		],
	},
	{
		title: "Cache + Storage",
		vars: [
			{
				key: "KV_REST_API_URL",
				label: "Upstash Redis REST URL",
				description: "Required for cache-backed features.",
				required: true,
			},
			{
				key: "KV_REST_API_TOKEN",
				label: "Upstash Redis REST token",
				description: "Required for cache-backed features.",
				required: true,
			},
			{
				key: "BLOB_READ_WRITE_TOKEN",
				label: "Vercel Blob read/write token",
				description: "Required for file uploads.",
				required: true,
			},
		],
	},
	{
		title: "Notifications",
		vars: [
			{
				key: "PUSHOVER_API_TOKEN",
				label: "Pushover API token",
				description: "Optional; sends admin alerts via Pushover.",
				required: false,
			},
			{
				key: "PUSHOVER_USER_KEY",
				label: "Pushover user key",
				description: "Optional; sends admin alerts via Pushover.",
				required: false,
			},
		],
	},
	{
		title: "Observability",
		vars: [
			{
				key: "NEXT_PUBLIC_OTEL_ENABLED",
				label: "Enable browser telemetry",
				description: "Optional; set to true/false to toggle.",
				required: false,
			},
			{
				key: "NEXT_PUBLIC_OTEL_SAMPLE_RATE",
				label: "Browser telemetry sample rate",
				description: "Optional; value between 0 and 1.",
				required: false,
			},
		],
	},
	{
		title: "Vercel Metadata (optional in local dev)",
		vars: [
			{
				key: "VERCEL_ENV",
				label: "Vercel environment",
				description: "Optional; set to production/preview/development.",
				required: false,
			},
			{
				key: "VERCEL_URL",
				label: "Vercel URL",
				description: "Optional; used to derive webhook URLs.",
				required: false,
			},
			{
				key: "VERCEL_PROJECT_PRODUCTION_URL",
				label: "Vercel production URL",
				description: "Optional; used to derive webhook URLs.",
				required: false,
			},
			{
				key: "SKIP_ENV_VALIDATION",
				label: "Skip env validation",
				description: "Optional; set to true to bypass validation.",
				required: false,
			},
		],
	},
];

const TWILIO_SENDER_KEYS = [
	"TWILIO_MESSAGING_SERVICE_SID",
	"TWILIO_WHATSAPP_FROM",
];

const AI_GATEWAY_KEYS = ["AI_GATEWAY_API_KEY", "VERCEL_AI_API_KEY"];

const OPENAI_GROUP_KEYS = ["OPENAI_API_KEY", ...AI_GATEWAY_KEYS];
const ANTHROPIC_GROUP_KEYS = ["ANTHROPIC_API_KEY", ...AI_GATEWAY_KEYS];

function stripEnvQuotes(value: string): string {
	const isQuoted =
		(value.startsWith('"') && value.endsWith('"')) ||
		(value.startsWith("'") && value.endsWith("'"));
	return isQuoted ? value.slice(1, -1) : value;
}

export function parseEnvFileValues(contents: string): Map<string, string> {
	const values = new Map<string, string>();

	for (const rawLine of contents.split(ENV_LINE_SPLIT_REGEX)) {
		const line = rawLine.trim();
		if (!line || line.startsWith("#")) {
			continue;
		}

		const match = ENV_VALUE_REGEX.exec(line);
		if (match?.[1] && match[2] !== undefined) {
			values.set(match[1], stripEnvQuotes(match[2]));
		}
	}

	return values;
}

export function parseEnvFileKeys(contents: string): Set<string> {
	return new Set(parseEnvFileValues(contents).keys());
}

export function serializeEnvValue(value: string): string {
	if (!value) {
		return "";
	}

	const needsQuotes = ENV_NEEDS_QUOTES_REGEX.test(value);
	return needsQuotes ? JSON.stringify(value) : value;
}

function formatEnvLine(params: PromptResult): string {
	return `${params.key}=${serializeEnvValue(params.value)}`;
}

async function readExistingEnvKeys(): Promise<Set<string>> {
	try {
		await access(resolve(ENV_FILE), constants.F_OK);
	} catch {
		return new Set<string>();
	}

	const contents = await readFile(resolve(ENV_FILE), "utf8");
	return parseEnvFileKeys(contents);
}

async function promptYesNo(
	rl: ReturnType<typeof createInterface>,
	message: string,
): Promise<boolean> {
	const answer = await rl.question(message);
	const normalized = answer.trim().toLowerCase();
	return normalized === "y" || normalized === "yes";
}

async function promptForValue(params: {
	rl: ReturnType<typeof createInterface>;
	prompt: string;
	required: boolean;
}): Promise<string | null> {
	const { rl, prompt, required } = params;

	while (true) {
		const answer = await rl.question(prompt);
		const value = answer.trim();
		if (!value) {
			if (required) {
				writeLine("This value is required. Please enter a value.");
				continue;
			}
			return null;
		}
		return value;
	}
}

function hasConfiguredKey(
	params: { existing: Set<string>; collected: Map<string, string> },
	key: string,
): boolean {
	return params.existing.has(key) || params.collected.has(key);
}

function hasAnyConfiguredKey(params: {
	existing: Set<string>;
	collected: Map<string, string>;
	keys: string[];
}): boolean {
	const { existing, collected, keys } = params;
	return keys.some((key) => hasConfiguredKey({ existing, collected }, key));
}

function writeLine(message: string): void {
	stdout.write(`${message}\n`);
}

function writeError(message: string): void {
	stderr.write(`${message}\n`);
}

function formatPromptText(prompt: EnvVarPrompt): string {
	const requirement = prompt.required
		? "required"
		: "optional - press Enter to skip";
	const exampleText = prompt.example ? ` Example: ${prompt.example}` : "";
	return `${prompt.key} (${requirement}) - ${prompt.label}. ${prompt.description}${exampleText}\n> `;
}

async function promptEntry(params: {
	rl: ReturnType<typeof createInterface>;
	existingKeys: Set<string>;
	collected: Map<string, string>;
	entry: EnvVarPrompt;
}): Promise<void> {
	const { rl, existingKeys, collected, entry } = params;
	if (existingKeys.has(entry.key)) {
		return;
	}

	const value = await promptForValue({
		rl,
		prompt: formatPromptText(entry),
		required: entry.required,
	});
	if (value) {
		collected.set(entry.key, value);
	}
}

async function promptKeyIfMissing(params: {
	rl: ReturnType<typeof createInterface>;
	existingKeys: Set<string>;
	collected: Map<string, string>;
	key: string;
	required: boolean;
}): Promise<boolean> {
	const { rl, existingKeys, collected, key, required } = params;
	if (hasConfiguredKey({ existing: existingKeys, collected }, key)) {
		return true;
	}

	const entry = findPromptByKey(key);
	if (!entry) {
		return false;
	}

	const value = await promptForValue({
		rl,
		prompt: formatPromptText(entry),
		required,
	});
	if (value) {
		collected.set(key, value);
		return true;
	}
	return false;
}

async function ensureTwilioSender(params: {
	rl: ReturnType<typeof createInterface>;
	existingKeys: Set<string>;
	collected: Map<string, string>;
}): Promise<void> {
	const { rl, existingKeys, collected } = params;
	if (
		hasAnyConfiguredKey({
			existing: existingKeys,
			collected,
			keys: TWILIO_SENDER_KEYS,
		})
	) {
		return;
	}

	const messagingServiceSet = await promptKeyIfMissing({
		rl,
		existingKeys,
		collected,
		key: "TWILIO_MESSAGING_SERVICE_SID",
		required: false,
	});
	if (messagingServiceSet) {
		return;
	}

	await promptKeyIfMissing({
		rl,
		existingKeys,
		collected,
		key: "TWILIO_WHATSAPP_FROM",
		required: true,
	});
}

async function ensureAiProvider(params: {
	rl: ReturnType<typeof createInterface>;
	existingKeys: Set<string>;
	collected: Map<string, string>;
	groupKeys: string[];
	groupLabel: string;
}): Promise<void> {
	const { rl, existingKeys, collected, groupKeys, groupLabel } = params;
	if (
		hasAnyConfiguredKey({
			existing: existingKeys,
			collected,
			keys: groupKeys,
		})
	) {
		return;
	}

	writeLine(`At least one key is required for ${groupLabel}.`);
	while (true) {
		for (const key of groupKeys) {
			const satisfied = await promptKeyIfMissing({
				rl,
				existingKeys,
				collected,
				key,
				required: true,
			});
			if (satisfied) {
				return;
			}
		}

		writeLine(`Please provide at least one key for ${groupLabel} to continue.`);
	}
}

function findPromptByKey(key: string): EnvVarPrompt | null {
	for (const section of ENV_SECTIONS) {
		for (const entry of section.vars) {
			if (entry.key === key) {
				return entry;
			}
		}
	}
	return null;
}

function shouldSkipEntryKey(key: string): boolean {
	return (
		TWILIO_SENDER_KEYS.includes(key) ||
		OPENAI_GROUP_KEYS.includes(key) ||
		ANTHROPIC_GROUP_KEYS.includes(key)
	);
}

async function collectEnvEntries(params: {
	rl: ReturnType<typeof createInterface>;
	existingKeys: Set<string>;
}): Promise<Map<string, string>> {
	const { rl, existingKeys } = params;
	const collected = new Map<string, string>();

	for (const section of ENV_SECTIONS) {
		writeLine("");
		writeLine(`[${section.title}]`);
		for (const entry of section.vars) {
			if (existingKeys.has(entry.key) || shouldSkipEntryKey(entry.key)) {
				continue;
			}

			await promptEntry({ rl, existingKeys, collected, entry });
		}
	}

	return collected;
}

function writeMissingEnvNotice(): void {
	writeLine("");
	writeLine("Please pull env vars first:");
	writeLine("1) Run `vercel env pull .env.local`.");
	writeLine("2) Re-run this setup script.");
}

function writeCompletionMessage(entryCount: number): void {
	writeLine("");
	writeLine("Setup complete.");
	if (entryCount === 0) {
		writeLine("No new environment variables were added.");
	} else {
		writeLine(`Appended ${entryCount} entries to ${ENV_FILE}.`);
	}
	writeLine("");
	writeLine("Sync to Vercel:");
	writeLine("1) Review .env.local for correctness.");
	writeLine("2) Add missing values in Vercel using `vercel env add`.");
	writeLine("3) Run `vercel env pull .env.local` to verify.");
}

async function writeEnvFile(params: {
	entries: PromptResult[];
}): Promise<void> {
	const { entries } = params;
	if (entries.length === 0) {
		return;
	}

	const lines = entries.map((entry) => formatEnvLine(entry)).join("\n");
	try {
		await access(resolve(ENV_FILE), constants.F_OK);
		const existingContents = await readFile(resolve(ENV_FILE), "utf8");
		const needsNewline =
			existingContents.length > 0 && !existingContents.endsWith("\n");
		const prefix = needsNewline ? "\n" : "";
		await appendFile(resolve(ENV_FILE), `${prefix}${lines}\n`, "utf8");
	} catch {
		await writeFile(resolve(ENV_FILE), `${lines}\n`, "utf8");
	}
}

async function main() {
	const rl = createInterface({ input: stdin, output: stdout });
	try {
		writeLine("Environment setup");
		const confirmed = await promptYesNo(
			rl,
			"Have you pulled env vars from Vercel into .env.local? (y/N) ",
		);
		if (!confirmed) {
			writeMissingEnvNotice();
			process.exitCode = 1;
			return;
		}

		const existingKeys = await readExistingEnvKeys();
		const collected = await collectEnvEntries({ rl, existingKeys });

		await ensureTwilioSender({
			rl,
			existingKeys,
			collected,
		});

		await ensureAiProvider({
			rl,
			existingKeys,
			collected,
			groupKeys: OPENAI_GROUP_KEYS,
			groupLabel: "OpenAI support",
		});

		await ensureAiProvider({
			rl,
			existingKeys,
			collected,
			groupKeys: ANTHROPIC_GROUP_KEYS,
			groupLabel: "Anthropic support",
		});

		const entries = Array.from(collected.entries()).map(([key, value]) => ({
			key,
			value,
		}));

		await writeEnvFile({ entries });

		writeCompletionMessage(entries.length);
	} finally {
		rl.close();
	}
}

const scriptPath = resolve(process.argv[1] ?? "");
const currentPath = fileURLToPath(import.meta.url);

if (scriptPath === currentPath) {
	main().catch((error) => {
		const message = error instanceof Error ? error.message : String(error);
		writeError(`Setup failed: ${message}`);
		process.exitCode = 1;
	});
}
