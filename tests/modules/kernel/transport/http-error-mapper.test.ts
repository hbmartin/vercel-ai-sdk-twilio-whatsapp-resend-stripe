import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: () => ({
		debug: vi.fn(),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	}),
	getRequestContext: () => ({ requestId: "req-123" }),
}));

import { AppError, ValidationError } from "@/modules/kernel/domain/errors";
import { mapErrorToResponse } from "@/modules/kernel/transport";

describe("mapErrorToResponse", () => {
	it("maps AppError to a structured response", async () => {
		const error = new AppError({
			code: "chat.not_found",
			message: "Chat missing",
			category: "not_found",
			cause: "missing",
		});

		const response = mapErrorToResponse(error);
		const body = await response.json();

		expect(response.status).toBe(404);
		expect(body).toMatchObject({
			code: "chat.not_found",
			message: "Chat missing",
			cause: "missing",
			requestId: "req-123",
		});
	});

	it("includes details when provided", async () => {
		const error = new AppError({
			code: "bad_request:api",
			message: "Invalid input",
			category: "bad_request",
			details: { field: "email", reason: "invalid format" },
		});

		const response = mapErrorToResponse(error);
		const body = await response.json();

		expect(response.status).toBe(400);
		expect(body.details).toEqual({ field: "email", reason: "invalid format" });
	});

	it("returns generic message for database surface errors (log-only)", async () => {
		const error = new AppError({
			code: "bad_request:database",
			message: "Query failed with SQL syntax error",
			category: "bad_request",
			cause: "SQL syntax error near 'SELECT'",
		});

		const response = mapErrorToResponse(error);
		const body = await response.json();

		expect(response.status).toBe(400);
		expect(body.code).toBe("");
		expect(body.message).toBe("Something went wrong. Please try again later.");
		expect(body.cause).toBeUndefined();
		expect(body.requestId).toBe("req-123");
	});

	it("falls back to 500 for unknown errors", async () => {
		const response = mapErrorToResponse(new Error("boom"));
		const body = await response.json();

		expect(response.status).toBe(500);
		expect(body.code).toBe("system.unexpected");
		expect(body.requestId).toBe("req-123");
	});

	it("maps ValidationError to 400 with field-level details", async () => {
		const error = new ValidationError("Invalid pagination parameters", {
			fieldErrors: {
				page: ["Page must be an integer >= 1"],
				limit: ["Limit must be an integer between 1 and 100"],
			},
		});

		const response = mapErrorToResponse(error);
		const body = await response.json();

		expect(response.status).toBe(400);
		expect(body.code).toBe("validation.failed");
		expect(body.message).toBe("Invalid pagination parameters");
		expect(body.requestId).toBe("req-123");
		expect(body.details).toEqual({
			fieldErrors: {
				page: ["Page must be an integer >= 1"],
				limit: ["Limit must be an integer between 1 and 100"],
			},
			formErrors: [],
		});
	});

	it("maps ValidationError with form-level errors", async () => {
		const error = new ValidationError("Validation failed", {
			formErrors: ["At least one field is required"],
		});

		const response = mapErrorToResponse(error);
		const body = await response.json();

		expect(response.status).toBe(400);
		expect(body.code).toBe("validation.failed");
		expect(body.details).toEqual({
			fieldErrors: {},
			formErrors: ["At least one field is required"],
		});
	});
});
