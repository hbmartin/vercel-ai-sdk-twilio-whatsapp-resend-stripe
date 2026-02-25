import { AppError } from "./app-error";

export interface DatabaseErrorOptions {
	operation: string;
	cause: string;
	context?: Record<string, unknown> | undefined;
}

export class DatabaseError extends AppError {
	readonly operation: string;

	constructor(options: DatabaseErrorOptions) {
		super({
			code: "database.error",
			message: `Failed to ${options.operation}`,
			category: "system",
			cause: options.cause,
			details: options.context,
		});
		this.name = "DatabaseError";
		this.operation = options.operation;
	}
}

export function createDatabaseError(
	operation: string,
	error: unknown,
	context?: Record<string, unknown> | undefined,
): DatabaseError {
	const cause = error instanceof Error ? error.message : String(error);
	return new DatabaseError({ operation, cause, context });
}
