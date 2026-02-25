import { describe, expect, it } from "vitest";
import {
	ChatSDKError,
	ERROR_SURFACES,
	ERROR_TYPES,
	type ErrorCode,
	getErrorTypeByStatusCode,
	getMessageByErrorCode,
	InternalError,
	isErrorCode,
	isInternalError,
	isRateLimitExceededError,
	isValidationError,
	LOG_ONLY_SURFACES,
	RateLimitExceededError,
	type Surface,
	ValidationError,
} from "@/modules/kernel/domain/errors";

describe("modules/kernel/domain/errors", () => {
	describe("ERROR_TYPES", () => {
		it("contains all expected error types", () => {
			expect(ERROR_TYPES).toContain("bad_request");
			expect(ERROR_TYPES).toContain("unauthorized");
			expect(ERROR_TYPES).toContain("forbidden");
			expect(ERROR_TYPES).toContain("not_found");
			expect(ERROR_TYPES).toContain("rate_limit");
			expect(ERROR_TYPES).toContain("offline");
			expect(ERROR_TYPES).toContain("fetch_error");
		});

		it("is a readonly array", () => {
			expect(Array.isArray(ERROR_TYPES)).toBe(true);
		});
	});

	describe("ERROR_SURFACES", () => {
		it("contains all expected surfaces", () => {
			const expectedSurfaces = [
				"chat",
				"auth",
				"api",
				"stream",
				"database",
				"history",
				"vote",
				"document",
				"suggestions",
				"activate_gateway",
			];

			for (const surface of expectedSurfaces) {
				expect(ERROR_SURFACES).toContain(surface);
			}
		});

		it("is a readonly array", () => {
			expect(Array.isArray(ERROR_SURFACES)).toBe(true);
		});
	});

	describe("isErrorCode", () => {
		it("returns true for valid error codes", () => {
			expect(isErrorCode("bad_request:api")).toBe(true);
			expect(isErrorCode("unauthorized:auth")).toBe(true);
			expect(isErrorCode("not_found:chat")).toBe(true);
			expect(isErrorCode("offline:database")).toBe(true);
			expect(isErrorCode("fetch_error:api")).toBe(true);
		});

		it("returns false for invalid error types", () => {
			expect(isErrorCode("invalid_type:api")).toBe(false);
			expect(isErrorCode("unknown:chat")).toBe(false);
		});

		it("returns false for invalid surfaces", () => {
			expect(isErrorCode("bad_request:invalid_surface")).toBe(false);
			expect(isErrorCode("unauthorized:unknown")).toBe(false);
		});

		it("returns false for malformed codes", () => {
			expect(isErrorCode("bad_request")).toBe(false);
			expect(isErrorCode("api")).toBe(false);
			expect(isErrorCode("")).toBe(false);
			expect(isErrorCode("bad_request:api:extra")).toBe(false);
		});
	});

	describe("LOG_ONLY_SURFACES", () => {
		it("contains database surface", () => {
			expect(LOG_ONLY_SURFACES.has("database")).toBe(true);
		});

		it("does not contain non-log surfaces", () => {
			const nonLogSurfaces: Surface[] = [
				"chat",
				"auth",
				"api",
				"stream",
				"history",
				"vote",
				"document",
				"suggestions",
				"activate_gateway",
			];

			for (const surface of nonLogSurfaces) {
				expect(LOG_ONLY_SURFACES.has(surface)).toBe(false);
			}
		});
	});

	describe("getErrorTypeByStatusCode", () => {
		it("maps 400 to bad_request", () => {
			expect(getErrorTypeByStatusCode(400)).toBe("bad_request");
		});

		it("maps 401 to unauthorized", () => {
			expect(getErrorTypeByStatusCode(401)).toBe("unauthorized");
		});

		it("maps 403 to forbidden", () => {
			expect(getErrorTypeByStatusCode(403)).toBe("forbidden");
		});

		it("maps 404 to not_found", () => {
			expect(getErrorTypeByStatusCode(404)).toBe("not_found");
		});

		it("maps 429 to rate_limit", () => {
			expect(getErrorTypeByStatusCode(429)).toBe("rate_limit");
		});

		it("maps 503 to fetch_error", () => {
			expect(getErrorTypeByStatusCode(503)).toBe("fetch_error");
		});

		it("maps 500 to server_error", () => {
			expect(getErrorTypeByStatusCode(500)).toBe("server_error");
		});

		it("maps unknown status codes to fetch_error", () => {
			expect(getErrorTypeByStatusCode(502)).toBe("fetch_error");
			expect(getErrorTypeByStatusCode(504)).toBe("fetch_error");
			expect(getErrorTypeByStatusCode(418)).toBe("fetch_error");
		});
	});

	describe("ChatSDKError", () => {
		it("parses error code correctly", () => {
			const error = new ChatSDKError("bad_request:api");

			expect(error.type).toBe("bad_request");
			expect(error.surface).toBe("api");
			expect(error.statusCode).toBe(400);
		});

		it("sets cause when provided", () => {
			const error = new ChatSDKError("unauthorized:auth", "Missing token");

			expect(error.cause).toBe("Missing token");
		});

		it("sets appropriate message", () => {
			const error = new ChatSDKError("rate_limit:chat");

			expect(error.message).toContain("exceeded your maximum number");
		});

		it("extends Error", () => {
			const error = new ChatSDKError("bad_request:api");
			expect(error).toBeInstanceOf(Error);
		});
	});

	describe("getMessageByErrorCode", () => {
		it("returns database error message for database codes", () => {
			const message = getMessageByErrorCode("bad_request:database");
			expect(message).toContain("database query");
		});

		it("returns specific message for bad_request:api", () => {
			const message = getMessageByErrorCode("bad_request:api");
			expect(message).toContain("couldn't be processed");
		});

		it("returns specific message for bad_request:activate_gateway", () => {
			const message = getMessageByErrorCode("bad_request:activate_gateway");
			expect(message).toContain("credit card");
		});

		it("returns specific message for unauthorized:auth", () => {
			const message = getMessageByErrorCode("unauthorized:auth");
			expect(message).toContain("sign in");
		});

		it("returns specific message for forbidden:auth", () => {
			const message = getMessageByErrorCode("forbidden:auth");
			expect(message).toContain("does not have access");
		});

		it("returns specific message for rate_limit:chat", () => {
			const message = getMessageByErrorCode("rate_limit:chat");
			expect(message).toContain("exceeded your maximum");
		});

		it("returns specific message for not_found:chat", () => {
			const message = getMessageByErrorCode("not_found:chat");
			expect(message).toContain("was not found");
		});

		it("returns specific message for forbidden:chat", () => {
			const message = getMessageByErrorCode("forbidden:chat");
			expect(message).toContain("belongs to another user");
		});

		it("returns specific message for unauthorized:chat", () => {
			const message = getMessageByErrorCode("unauthorized:chat");
			expect(message).toContain("sign in to view");
		});

		it("returns specific message for offline:chat", () => {
			const message = getMessageByErrorCode("offline:chat");
			expect(message).toContain("internet connection");
		});

		it("returns specific message for not_found:document", () => {
			const message = getMessageByErrorCode("not_found:document");
			expect(message).toContain("document was not found");
		});

		it("returns specific message for forbidden:document", () => {
			const message = getMessageByErrorCode("forbidden:document");
			expect(message).toContain("document belongs to another user");
		});

		it("returns specific message for unauthorized:document", () => {
			const message = getMessageByErrorCode("unauthorized:document");
			expect(message).toContain("sign in to view this document");
		});

		it("returns specific message for bad_request:document", () => {
			const message = getMessageByErrorCode("bad_request:document");
			expect(message).toContain("create or update the document");
		});

		it("returns default message for unknown error codes", () => {
			const message = getMessageByErrorCode("unknown:unknown" as ErrorCode);
			expect(message).toContain("Something went wrong");
		});
	});

	describe("status codes", () => {
		const statusCodeTests: Array<{ code: ErrorCode; expected: number }> = [
			{ code: "bad_request:api", expected: 400 },
			{ code: "unauthorized:auth", expected: 401 },
			{ code: "forbidden:chat", expected: 403 },
			{ code: "not_found:document", expected: 404 },
			{ code: "rate_limit:chat", expected: 429 },
			{ code: "offline:chat", expected: 500 },
			{ code: "fetch_error:api", expected: 503 },
		];

		for (const { code, expected } of statusCodeTests) {
			it(`returns ${expected} for ${code}`, () => {
				const error = new ChatSDKError(code);
				expect(error.statusCode).toBe(expected);
			});
		}

		it("throws for unknown error types", () => {
			// Cast to ErrorCode to exercise the invalid-code guard
			expect(() => new ChatSDKError("unknown_type:api" as ErrorCode)).toThrow(
				"Invalid error code: unknown_type:api",
			);
		});
	});

	describe("RateLimitExceededError", () => {
		const sampleMetadata = {
			key: "whatsapp:sender:test",
			remaining: 0,
			reset: Date.now() + 60_000, // 1 minute from now
		};

		it("creates error with correct message", () => {
			const error = new RateLimitExceededError(sampleMetadata);

			expect(error.message).toContain("Rate limit exceeded");
			expect(error.message).toContain(sampleMetadata.key);
			expect(error.message).toContain("Resets at");
		});

		it("stores metadata correctly", () => {
			const error = new RateLimitExceededError(sampleMetadata);

			expect(error.metadata.key).toBe(sampleMetadata.key);
			expect(error.metadata.remaining).toBe(sampleMetadata.remaining);
			expect(error.metadata.reset).toBe(sampleMetadata.reset);
		});

		it("has correct name property", () => {
			const error = new RateLimitExceededError(sampleMetadata);

			expect(error.name).toBe("RateLimitExceededError");
		});

		it("extends Error", () => {
			const error = new RateLimitExceededError(sampleMetadata);

			expect(error).toBeInstanceOf(Error);
		});

		describe("resetDate getter", () => {
			it("returns Date object for reset time", () => {
				const error = new RateLimitExceededError(sampleMetadata);

				expect(error.resetDate).toBeInstanceOf(Date);
				expect(error.resetDate.getTime()).toBe(sampleMetadata.reset);
			});
		});

		describe("getMsUntilReset", () => {
			it("returns positive ms when reset is in the future", () => {
				const now = new Date(1_000_000);
				const futureReset = now.getTime() + 30_000;
				const error = new RateLimitExceededError({
					...sampleMetadata,
					reset: futureReset,
				});

				expect(error.getMsUntilReset(now)).toBe(30_000);
			});

			it("returns 0 when reset is in the past", () => {
				const now = new Date(1_000_000);
				const pastReset = now.getTime() - 1000;
				const error = new RateLimitExceededError({
					...sampleMetadata,
					reset: pastReset,
				});

				expect(error.getMsUntilReset(now)).toBe(0);
			});
		});
	});

	describe("isRateLimitExceededError", () => {
		it("returns true for RateLimitExceededError", () => {
			const error = new RateLimitExceededError({
				key: "test",
				remaining: 0,
				reset: Date.now(),
			});

			expect(isRateLimitExceededError(error)).toBe(true);
		});

		it("returns false for generic Error", () => {
			const error = new Error("Rate limit exceeded");

			expect(isRateLimitExceededError(error)).toBe(false);
		});

		it("returns false for null", () => {
			expect(isRateLimitExceededError(null)).toBe(false);
		});

		it("returns false for undefined", () => {
			expect(isRateLimitExceededError(undefined)).toBe(false);
		});

		it("returns false for non-error objects", () => {
			expect(isRateLimitExceededError({ message: "test" })).toBe(false);
		});
	});

	describe("ValidationError", () => {
		it("creates error with message only (backwards compatible)", () => {
			const error = new ValidationError("Invalid input");

			expect(error.message).toBe("Invalid input");
			expect(error.name).toBe("ValidationError");
			expect(error.fieldErrors).toEqual({});
			expect(error.formErrors).toEqual([]);
		});

		it("creates error with structured details", () => {
			const error = new ValidationError("Validation failed", {
				fieldErrors: {
					email: ["Invalid email format"],
					age: ["Must be positive", "Must be an integer"],
				},
				formErrors: ["At least one contact method required"],
			});

			expect(error.message).toBe("Validation failed");
			expect(error.fieldErrors).toEqual({
				email: ["Invalid email format"],
				age: ["Must be positive", "Must be an integer"],
			});
			expect(error.formErrors).toEqual([
				"At least one contact method required",
			]);
		});

		it("extends Error", () => {
			const error = new ValidationError("Test");
			expect(error).toBeInstanceOf(Error);
		});

		describe("hasFieldError", () => {
			it("returns true when field has errors", () => {
				const error = new ValidationError("Validation failed", {
					fieldErrors: { email: ["Invalid"] },
				});

				expect(error.hasFieldError("email")).toBe(true);
			});

			it("returns false when field has no errors", () => {
				const error = new ValidationError("Validation failed", {
					fieldErrors: { email: ["Invalid"] },
				});

				expect(error.hasFieldError("name")).toBe(false);
			});

			it("returns false when field has empty array", () => {
				const error = new ValidationError("Validation failed", {
					fieldErrors: { email: [] },
				});

				expect(error.hasFieldError("email")).toBe(false);
			});
		});

		describe("getFieldErrors", () => {
			it("returns errors for existing field", () => {
				const error = new ValidationError("Validation failed", {
					fieldErrors: { email: ["Invalid", "Too long"] },
				});

				expect(error.getFieldErrors("email")).toEqual(["Invalid", "Too long"]);
			});

			it("returns empty array for non-existent field", () => {
				const error = new ValidationError("Validation failed", {
					fieldErrors: { email: ["Invalid"] },
				});

				expect(error.getFieldErrors("name")).toEqual([]);
			});
		});

		describe("fromZodError", () => {
			it("creates ValidationError from Zod-like error object", () => {
				const mockZodError = {
					flatten: () => ({
						fieldErrors: {
							email: ["Invalid email"],
							password: ["Too short"],
						},
						formErrors: ["Form is invalid"],
					}),
				};

				const error = ValidationError.fromZodError(mockZodError);

				expect(error.message).toBe("Validation failed");
				expect(error.fieldErrors).toEqual({
					email: ["Invalid email"],
					password: ["Too short"],
				});
				expect(error.formErrors).toEqual(["Form is invalid"]);
			});

			it("accepts custom message", () => {
				const mockZodError = {
					flatten: () => ({
						fieldErrors: {},
						formErrors: [],
					}),
				};

				const error = ValidationError.fromZodError(
					mockZodError,
					"Custom validation message",
				);

				expect(error.message).toBe("Custom validation message");
			});
		});
	});

	describe("isValidationError", () => {
		it("returns true for ValidationError", () => {
			const error = new ValidationError("Test");
			expect(isValidationError(error)).toBe(true);
		});

		it("returns true for ValidationError with details", () => {
			const error = new ValidationError("Test", {
				fieldErrors: { email: ["Invalid"] },
			});
			expect(isValidationError(error)).toBe(true);
		});

		it("returns false for generic Error", () => {
			const error = new Error("Test");
			expect(isValidationError(error)).toBe(false);
		});

		it("returns false for null", () => {
			expect(isValidationError(null)).toBe(false);
		});

		it("returns false for undefined", () => {
			expect(isValidationError(undefined)).toBe(false);
		});

		it("returns false for non-error objects", () => {
			expect(isValidationError({ message: "test" })).toBe(false);
		});
	});

	describe("InternalError", () => {
		it("creates error with message and system category", () => {
			const error = new InternalError("Invariant failed");

			expect(error.message).toBe("Invariant failed");
			expect(error.name).toBe("InternalError");
			expect(error.category).toBe("system");
			expect(error.code).toBe("system:internal");
		});

		it("stores details when provided", () => {
			const error = new InternalError("Invariant failed", {
				context: "twilio-message-sender",
			});

			expect(error.details).toEqual({ context: "twilio-message-sender" });
		});

		it("extends Error", () => {
			const error = new InternalError("Test");
			expect(error).toBeInstanceOf(Error);
		});
	});

	describe("isInternalError", () => {
		it("returns true for InternalError", () => {
			const error = new InternalError("Test");
			expect(isInternalError(error)).toBe(true);
		});

		it("returns false for generic Error", () => {
			const error = new Error("Test");
			expect(isInternalError(error)).toBe(false);
		});

		it("returns false for null", () => {
			expect(isInternalError(null)).toBe(false);
		});

		it("returns false for undefined", () => {
			expect(isInternalError(undefined)).toBe(false);
		});

		it("returns false for non-error objects", () => {
			expect(isInternalError({ message: "test" })).toBe(false);
		});
	});
});
