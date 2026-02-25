import { createLogger } from "@/modules/kernel/observability";
import { mapErrorToResponse } from "./http-error-mapper";

type HttpHandler = () => Response | Promise<Response>;

const logger = createLogger("http-error-handler");

export async function handleHttpErrors(
	handler: HttpHandler,
): Promise<Response> {
	try {
		return await handler();
	} catch (error) {
		logger.error({
			event: "http.request.error",
			error: error instanceof Error ? error.message : String(error),
			exception: error instanceof Error ? error : undefined,
		});
		return mapErrorToResponse(error);
	}
}
