import { AppError, type AppErrorCategory } from "./app-error";
import {
	ERROR_SURFACES,
	ERROR_TYPES,
	type ErrorCode,
	type ErrorType,
	getMessageByErrorCode,
	getStatusCodeByType,
	type Surface,
} from "./error-types";
import { InvalidErrorCodeError } from "./invalid-error-code-error";

function mapErrorTypeToCategory(type: ErrorType): AppErrorCategory {
	switch (type) {
		case "bad_request":
			return "bad_request";
		case "unauthorized":
			return "unauthorized";
		case "forbidden":
			return "forbidden";
		case "not_found":
			return "not_found";
		case "rate_limit":
			return "rate_limit";
		default:
			return "system";
	}
}

function parseErrorCode(errorCode: ErrorCode): {
	type: ErrorType;
	surface: Surface;
} {
	const [type, surface] = errorCode.split(":");
	const errorType = ERROR_TYPES.find(
		(value): value is ErrorType => value === type,
	);
	const errorSurface = ERROR_SURFACES.find(
		(value): value is Surface => value === surface,
	);
	if (!(errorType && errorSurface)) {
		throw new InvalidErrorCodeError(errorCode);
	}
	return { type: errorType, surface: errorSurface };
}

/**
 * Client-side error class for HTTP fetch errors.
 * Used in browser code to handle API error responses with typed error codes.
 */
export class ChatSDKError extends AppError {
	readonly type: ErrorType;
	readonly surface: Surface;
	readonly statusCode: number;

	constructor(errorCode: ErrorCode, errorCause?: unknown) {
		const { type: errorType, surface } = parseErrorCode(errorCode);
		const statusCode = getStatusCodeByType(errorType);

		super({
			code: errorCode,
			message: getMessageByErrorCode(errorCode),
			category: mapErrorTypeToCategory(errorType),
			status: statusCode,
			cause: errorCause,
			details: { surface },
		});

		this.name = "ChatSDKError";
		this.type = errorType;
		this.surface = surface;
		this.statusCode = statusCode;
	}
}
