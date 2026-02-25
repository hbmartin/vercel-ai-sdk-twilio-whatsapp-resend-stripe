import { AppError } from "./app-error";

/**
 * Error thrown when required configuration is missing or invalid.
 * Used for environment variables, config files, and startup validation.
 */
export class ConfigurationError extends AppError {
	constructor(message: string, details?: Record<string, unknown>) {
		super({
			code: "system:configuration",
			message,
			category: "system",
			details,
		});
		this.name = "ConfigurationError";
	}
}
