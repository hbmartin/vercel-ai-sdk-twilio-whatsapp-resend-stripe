import { AppError } from "./app-error";

/**
 * Structured field-level validation errors.
 * Maps field names to arrays of error messages (or undefined if no errors for that field).
 * Matches Zod's ZodFlattenedError.fieldErrors type.
 */
export type FieldErrors = Record<string, string[] | undefined>;

/**
 * Structured details for validation errors.
 * Enables better debugging and specific user feedback.
 */
export interface ValidationErrorDetails extends Record<string, unknown> {
	/** Field-level errors (field name → error messages) */
	fieldErrors?: FieldErrors;
	/** Form-level errors not tied to a specific field */
	formErrors?: string[];
}

/**
 * Domain error for validation failures.
 * Use for input validation errors at domain/application boundaries.
 *
 * Supports both simple string messages and structured error details
 * for better debugging and user feedback.
 *
 * @example
 * // Simple usage
 * throw new ValidationError("Invalid input");
 *
 * @example
 * // With structured details
 * throw new ValidationError("Validation failed", {
 *   fieldErrors: { email: ["Invalid email format"], age: ["Must be positive"] },
 *   formErrors: ["At least one contact method required"],
 * });
 *
 * @example
 * // From Zod error
 * const result = schema.safeParse(input);
 * if (!result.success) {
 *   throw ValidationError.fromZodError(result.error);
 * }
 */
export class ValidationError extends AppError {
	readonly validationDetails: ValidationErrorDetails;

	constructor(message: string, validationDetails: ValidationErrorDetails = {}) {
		super({
			code: "bad_request:validation",
			message,
			category: "bad_request",
			details: validationDetails,
		});
		this.name = "ValidationError";
		this.validationDetails = validationDetails;
	}

	/** Field-level errors (convenience accessor) */
	get fieldErrors(): FieldErrors {
		return this.validationDetails.fieldErrors ?? {};
	}

	/** Form-level errors (convenience accessor) */
	get formErrors(): string[] {
		return this.validationDetails.formErrors ?? [];
	}

	/** Check if a specific field has errors */
	hasFieldError(field: string): boolean {
		const errors = this.validationDetails.fieldErrors?.[field];
		return errors !== undefined && errors.length > 0;
	}

	/** Get errors for a specific field */
	getFieldErrors(field: string): string[] {
		return this.validationDetails.fieldErrors?.[field] ?? [];
	}

	/**
	 * Create ValidationError from a Zod error.
	 * Extracts field-level and form-level errors from the Zod flatten format.
	 */
	static fromZodError(
		zodError: {
			flatten: () => { fieldErrors: FieldErrors; formErrors: string[] };
		},
		message = "Validation failed",
	): ValidationError {
		const flattened = zodError.flatten();
		return new ValidationError(message, {
			fieldErrors: flattened.fieldErrors,
			formErrors: flattened.formErrors,
		});
	}
}

/**
 * Type guard to check if an error is a ValidationError.
 */
export function isValidationError(error: unknown): error is ValidationError {
	return error instanceof ValidationError;
}
