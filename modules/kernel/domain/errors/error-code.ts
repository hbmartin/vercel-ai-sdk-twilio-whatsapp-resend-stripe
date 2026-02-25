import { AppError, type AppErrorCategory } from "./app-error";
import { type ErrorCode, getMessageByErrorCode } from "./error-types";

export interface AppErrorCodeOptions {
	cause?: string | undefined;
	details?: Record<string, unknown> | undefined;
	message?: string | undefined;
	status?: number | undefined;
}

function categoryFromCode(code: ErrorCode): AppErrorCategory {
	if (code.startsWith("bad_request:")) {
		return "bad_request";
	}
	if (code.startsWith("unauthorized:")) {
		return "unauthorized";
	}
	if (code.startsWith("forbidden:")) {
		return "forbidden";
	}
	if (code.startsWith("not_found:")) {
		return "not_found";
	}
	if (code.startsWith("rate_limit:")) {
		return "rate_limit";
	}
	if (code.startsWith("offline:")) {
		return "system";
	}
	if (code.startsWith("database:")) {
		return "system";
	}
	if (code.startsWith("server_error:")) {
		return "system";
	}
	return "system";
}

function statusFromCode(code: ErrorCode): number | undefined {
	if (code.startsWith("offline:")) {
		return 503;
	}
	if (code.startsWith("server_error:")) {
		return 500;
	}
	return;
}

export function createAppErrorFromCode(
	code: ErrorCode,
	options: AppErrorCodeOptions = {},
): AppError {
	const message = options.message ?? getMessageByErrorCode(code);
	return new AppError({
		code,
		message,
		category: categoryFromCode(code),
		status: options.status ?? statusFromCode(code),
		cause: options.cause,
		details: options.details,
	});
}
