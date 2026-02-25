import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExternalUserAuthority } from "@/modules/external-users";
import { createAttioExternalUserAuthority } from "@/modules/external-users/infrastructure/attio-external-user-authority";
import { asUserId } from "@/modules/kernel/domain";
import { ConfigurationError } from "@/modules/kernel/domain/errors";
import { createLogger } from "@/modules/kernel/observability";
import type { UserRepository } from "@/modules/users";
import type { User } from "@/modules/users/domain";
import { createUserRepository } from "@/modules/users/infrastructure/drizzle/user-repository-drizzle";

const ENV_VAR_REGEX = /^ATTIO_API_KEY=(.+)$/m;

export function readAttioApiKeyFromEnvFile(envContent: string): string | null {
	const match = envContent.match(ENV_VAR_REGEX);
	if (!match?.[1]) {
		return null;
	}
	const value = match[1].trim();
	if (
		(value.startsWith('"') && value.endsWith('"')) ||
		(value.startsWith("'") && value.endsWith("'"))
	) {
		return value.slice(1, -1);
	}
	return value;
}

function getAttioApiKey(): string {
	if (process.env["ATTIO_API_KEY"]) {
		return process.env["ATTIO_API_KEY"];
	}

	try {
		const envPath = resolve(process.cwd(), ".env.local");
		const envContent = readFileSync(envPath, "utf-8");
		const parsed = readAttioApiKeyFromEnvFile(envContent);
		if (parsed) {
			return parsed;
		}
	} catch {
		// .env.local doesn't exist or can't be read
	}

	throw new ConfigurationError(
		"ATTIO_API_KEY not found. Set it as an environment variable or in .env.local",
	);
}

export interface DumpExternalUserDependencies {
	userRepository: UserRepository;
	authority: ExternalUserAuthority;
}

export interface DumpExternalUserResult {
	localUser: User;
	authorization: Awaited<
		ReturnType<ExternalUserAuthority["authorizeAndGetUser"]>
	>;
	enrichedProfile: Awaited<
		ReturnType<NonNullable<ExternalUserAuthority["getEnrichedProfile"]>>
	>;
}

export async function dumpExternalUser(
	rawUserId: string,
	dependencies: DumpExternalUserDependencies,
): Promise<DumpExternalUserResult> {
	const userId = asUserId(rawUserId);
	const user = await dependencies.userRepository.getById(userId);

	if (!user) {
		throw new Error(`User not found: ${rawUserId}`);
	}

	if (user.kind !== "external") {
		return {
			localUser: user,
			authorization: { outcome: "unauthorized" },
			enrichedProfile: null,
		};
	}

	const authorization = await dependencies.authority.authorizeAndGetUser({
		phone: user.phone,
		externalRef: user.externalRef,
	});

	const enrichedProfile =
		(await dependencies.authority.getEnrichedProfile?.({
			externalRef: user.externalRef,
		})) ?? null;

	return { localUser: user, authorization, enrichedProfile };
}

function printResult(result: DumpExternalUserResult): void {
	console.log("=== Local User Record ===");
	console.log(JSON.stringify(result.localUser, null, 2));

	if (result.localUser.kind !== "external") {
		console.log("\nUser is not an external user — no Attio data to fetch.");
		return;
	}

	console.log("\n=== Attio Authorization (same as onboarding) ===");
	console.log(JSON.stringify(result.authorization, null, 2));

	console.log("\n=== Attio Enriched Profile ===");
	console.log(JSON.stringify(result.enrichedProfile, null, 2));
}

async function main() {
	const rawUserId = process.argv[2];

	if (!rawUserId) {
		console.error("Usage: pnpm admin:dump-external-user <user-id>");
		process.exit(1);
	}

	const apiKey = getAttioApiKey();
	const logger = createLogger("scripts.dump-external-user");

	const result = await dumpExternalUser(rawUserId, {
		userRepository: createUserRepository(),
		authority: createAttioExternalUserAuthority({ apiKey, logger }),
	});

	printResult(result);
}

const currentScriptPath = resolve(fileURLToPath(import.meta.url));
const invokedScriptPath = process.argv[1] ? resolve(process.argv[1]) : "";

if (invokedScriptPath === currentScriptPath) {
	main().catch((error) => {
		const message = error instanceof Error ? error.message : String(error);
		console.error(`Failed: ${message}`);
		process.exit(1);
	});
}
