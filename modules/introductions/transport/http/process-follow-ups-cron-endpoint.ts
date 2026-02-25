import {
	createLogger,
	type Logger,
	runWithRequestContext,
} from "@/modules/kernel/observability";
import {
	authorizeCronRequest,
	type CronAuthParams,
	type CronAuthResult,
} from "@/modules/kernel/transport";
import { createJsonUtf8Response } from "@/modules/kernel/transport/http-response";
import type { ProcessFollowUpsResult } from "../../application/use-cases/process-follow-ups";

const SERVICE_NAME = "cron-consent-follow-ups";

type AuthorizeCronRequest = (params: CronAuthParams) => CronAuthResult;

export interface ProcessFollowUpsCronEndpointDependencies {
	processFollowUps: () => Promise<ProcessFollowUpsResult>;
	authorizeCronRequest?: AuthorizeCronRequest;
	logger?: Logger;
}

function formatErrorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export function createProcessFollowUpsCronEndpoint(
	overrides: ProcessFollowUpsCronEndpointDependencies,
) {
	const logger = overrides.logger ?? createLogger(SERVICE_NAME);
	const { processFollowUps } = overrides;
	const authorize = overrides.authorizeCronRequest ?? authorizeCronRequest;

	return function processFollowUpsCronEndpoint(
		request: Request,
	): Promise<Response> {
		return runWithRequestContext({ request, service: SERVICE_NAME }, () =>
			executeCronJob({ authorize, processFollowUps, logger, request }),
		);
	};
}

async function executeCronJob(params: {
	authorize: AuthorizeCronRequest;
	processFollowUps: () => Promise<ProcessFollowUpsResult>;
	logger: Logger;
	request: Request;
}): Promise<Response> {
	const { authorize, processFollowUps, logger, request } = params;

	const authResult = authorize({ request, logger });
	if (!authResult.authorized) {
		return authResult.response;
	}

	try {
		const result = await processFollowUps();
		return createJsonUtf8Response({ body: result, status: 200 });
	} catch (error) {
		logger.error({
			event: "cron.consent_follow_ups_failed",
			error: formatErrorMessage(error),
		});
		return createJsonUtf8Response({
			body: { error: formatErrorMessage(error) },
			status: 500,
		});
	}
}
