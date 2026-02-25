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
import type { ReconcileDeliveryStatus } from "../../application/use-cases/reconcile-delivery-status";

const SERVICE_NAME = "cron-reconcile-delivery-status";

type ReconcileDeliveryStatusFn = (
	params?: ReconcileDeliveryStatus.Params,
) => Promise<ReconcileDeliveryStatus.Result>;

type AuthorizeCronRequest = (params: CronAuthParams) => CronAuthResult;

export interface ReconcileDeliveryStatusCronEndpointOverrides {
	reconcileDeliveryStatus: ReconcileDeliveryStatusFn;
	authorizeCronRequest?: AuthorizeCronRequest | undefined;
	logger?: Logger | undefined;
}

function createJsonResponse(params: {
	body: unknown;
	status: number;
}): Response {
	return createJsonUtf8Response({
		body: params.body,
		status: params.status,
	});
}

function createErrorResponse(params: {
	error: unknown;
	logger: Logger;
}): Response {
	const { error, logger } = params;
	const logMessage = error instanceof Error ? error.message : String(error);
	logger.error({
		event: "cron.reconcile_delivery_status_failed",
		error: logMessage,
	});

	const responseMessage =
		error instanceof Error ? error.message : "Unknown error";
	return createJsonResponse({
		body: { error: responseMessage },
		status: 500,
	});
}

export function createReconcileDeliveryStatusCronEndpoint(
	overrides: ReconcileDeliveryStatusCronEndpointOverrides,
) {
	const logger = overrides.logger ?? createLogger(SERVICE_NAME);
	const { reconcileDeliveryStatus } = overrides;
	const authorize = overrides.authorizeCronRequest ?? authorizeCronRequest;

	return function reconcileDeliveryStatusCronEndpoint(
		request: Request,
	): Promise<Response> {
		return runWithRequestContext(
			{ request, service: SERVICE_NAME },
			async () => {
				const authResult = authorize({ request, logger });
				if (!authResult.authorized) {
					return authResult.response;
				}

				try {
					const result = await reconcileDeliveryStatus();
					return createJsonResponse({ body: result, status: 200 });
				} catch (error) {
					return createErrorResponse({ error, logger });
				}
			},
		);
	};
}
