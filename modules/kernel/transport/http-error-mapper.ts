import {
	isAppError,
	isErrorCode,
	isValidationError,
	LOG_ONLY_SURFACES,
	type Surface,
} from "@/modules/kernel/domain";
import {
	createLogger,
	getRequestContext,
} from "@/modules/kernel/observability";

const errorLogger = createLogger("error");

interface ErrorResponseBody {
	code: string;
	message: string;
	cause?: string | undefined;
	requestId?: string | undefined;
	details?: Record<string, unknown> | undefined;
}

function buildResponse(status: number, body: ErrorResponseBody): Response {
	return Response.json(body, { status });
}

function extractSurface(code: string): Surface | undefined {
	if (!isErrorCode(code)) {
		return;
	}
	const parts = code.split(":");
	return parts[1] as Surface;
}

function shouldLogOnly(code: string): boolean {
	const surface = extractSurface(code);
	return surface !== undefined && LOG_ONLY_SURFACES.has(surface);
}

export function mapErrorToResponse(error: unknown): Response {
	const requestId = getRequestContext()?.requestId;

	// Check ValidationError first since it extends AppError
	if (isValidationError(error)) {
		return buildResponse(400, {
			code: "validation.failed",
			message: error.message,
			requestId,
			details: {
				fieldErrors: error.fieldErrors,
				formErrors: error.formErrors,
			},
		});
	}

	if (isAppError(error)) {
		if (shouldLogOnly(error.code)) {
			errorLogger.error({
				event: "error.logged",
				error: error.message,
				details: { code: error.code, cause: error.cause },
			});

			return buildResponse(error.status, {
				code: "",
				message: "Something went wrong. Please try again later.",
				requestId,
			});
		}

		return buildResponse(error.status, {
			code: error.code,
			message: error.message,
			cause: typeof error.cause === "string" ? error.cause : undefined,
			requestId,
			details: error.details,
		});
	}

	return buildResponse(500, {
		code: "system.unexpected",
		message: "Something went wrong. Please try again later.",
		requestId,
	});
}
