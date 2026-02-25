import { timingSafeEqual } from "node:crypto";
import { getCronConfig } from "@/modules/kernel/config/cron";
import type { Logger } from "@/modules/kernel/observability";
import { createJsonUtf8Response } from "./http-response";

export interface CronAuthParams {
	request: Request;
	logger: Logger;
}

export type CronAuthResult =
	| { authorized: true }
	| { authorized: false; response: Response };

const BEARER_PREFIX = "Bearer ";

function createUnauthorizedResponse(): Response {
	return createJsonUtf8Response({
		body: { error: "Unauthorized" },
		status: 401,
	});
}

function createUnauthorizedResult(): CronAuthResult {
	return {
		authorized: false,
		response: createUnauthorizedResponse(),
	};
}

function createAuthorizedResult(): CronAuthResult {
	return { authorized: true };
}

function createCronConfigInvalidLog(params: {
	logger: Logger;
	error: unknown;
}): void {
	params.logger.error({
		event: "cron.config_invalid",
		error:
			params.error instanceof Error
				? params.error.message
				: String(params.error),
	});
}

function extractCronSecret(request: Request): string | null {
	const authHeader = request.headers.get("authorization")?.trim();
	if (authHeader?.startsWith(BEARER_PREFIX)) {
		return authHeader.slice(BEARER_PREFIX.length).trim();
	}
	return request.headers.get("x-cron-secret");
}

function isValidSecret(params: {
	expectedSecret: string;
	providedSecret: string | null;
}): boolean {
	const { expectedSecret, providedSecret } = params;
	if (!providedSecret) {
		return false;
	}

	const providedBuf = Buffer.from(providedSecret);
	const expectedBuf = Buffer.from(expectedSecret);
	if (providedBuf.byteLength !== expectedBuf.byteLength) {
		return false;
	}

	return timingSafeEqual(providedBuf, expectedBuf);
}

export function authorizeCronRequest(params: CronAuthParams): CronAuthResult {
	const { request, logger } = params;
	let cronConfig: ReturnType<typeof getCronConfig>;
	try {
		cronConfig = getCronConfig();
	} catch (error) {
		createCronConfigInvalidLog({ logger, error });
		return createUnauthorizedResult();
	}
	if (!cronConfig.requireAuth) {
		return createAuthorizedResult();
	}

	const expectedSecret = cronConfig.cronSecret;
	if (!expectedSecret) {
		logger.error({ event: "cron.secret_not_configured" });
		return createUnauthorizedResult();
	}

	const providedSecret = extractCronSecret(request);
	if (!isValidSecret({ expectedSecret, providedSecret })) {
		return createUnauthorizedResult();
	}

	return createAuthorizedResult();
}
