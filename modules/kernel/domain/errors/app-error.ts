export type AppErrorCategory =
	| "bad_request"
	| "unauthorized"
	| "forbidden"
	| "not_found"
	| "rate_limit"
	| "conflict"
	| "system";

export interface AppErrorOptions {
	code: string;
	message: string;
	category: AppErrorCategory;
	status?: number | undefined;
	cause?: unknown;
	details?: Record<string, unknown> | undefined;
}

function getStatusForCategory(category: AppErrorCategory): number {
	switch (category) {
		case "bad_request":
			return 400;
		case "unauthorized":
			return 401;
		case "forbidden":
			return 403;
		case "not_found":
			return 404;
		case "conflict":
			return 409;
		case "rate_limit":
			return 429;
		default:
			return 500;
	}
}

export class AppError extends Error {
	readonly code: string;
	readonly category: AppErrorCategory;
	readonly status: number;
	override readonly cause?: unknown;
	readonly details?: Record<string, unknown> | undefined;

	constructor(options: AppErrorOptions) {
		super(options.message, { cause: options.cause });
		this.name = "AppError";
		this.code = options.code;
		this.category = options.category;
		this.status = options.status ?? getStatusForCategory(options.category);
		this.cause = options.cause;
		this.details = options.details;
	}
}

export function isAppError(error: unknown): error is AppError {
	return error instanceof AppError;
}
