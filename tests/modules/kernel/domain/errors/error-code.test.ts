import { describe, expect, it } from "vitest";
import type { ErrorCode } from "@/modules/kernel/domain/errors";
import { createAppErrorFromCode } from "@/modules/kernel/domain/errors/error-code";

describe("createAppErrorFromCode", () => {
	describe("categoryFromCode", () => {
		it("returns bad_request for bad_request: codes", () => {
			const error = createAppErrorFromCode("bad_request:api");
			expect(error.category).toBe("bad_request");
		});

		it("returns unauthorized for unauthorized: codes", () => {
			const error = createAppErrorFromCode("unauthorized:auth");
			expect(error.category).toBe("unauthorized");
		});

		it("returns forbidden for forbidden: codes", () => {
			const error = createAppErrorFromCode("forbidden:chat");
			expect(error.category).toBe("forbidden");
		});

		it("returns not_found for not_found: codes", () => {
			const error = createAppErrorFromCode("not_found:chat");
			expect(error.category).toBe("not_found");
		});

		it("returns rate_limit for rate_limit: codes", () => {
			const error = createAppErrorFromCode("rate_limit:chat");
			expect(error.category).toBe("rate_limit");
		});

		it("returns system for offline: codes", () => {
			const error = createAppErrorFromCode("offline:chat");
			expect(error.category).toBe("system");
		});

		it("returns system for database: codes", () => {
			const error = createAppErrorFromCode("bad_request:database");
			expect(error.category).toBe("bad_request");
		});

		it("returns system for server_error: codes", () => {
			const error = createAppErrorFromCode("server_error:api" as ErrorCode);
			expect(error.category).toBe("system");
		});

		it("returns system for unknown error type prefixes", () => {
			const error = createAppErrorFromCode("fetch_error:api");
			expect(error.category).toBe("system");
		});
	});

	describe("statusFromCode", () => {
		it("returns 503 for offline: codes", () => {
			const error = createAppErrorFromCode("offline:chat");
			expect(error.status).toBe(503);
		});

		it("returns 500 for server_error: codes", () => {
			const error = createAppErrorFromCode("server_error:api" as ErrorCode);
			expect(error.status).toBe(500);
		});

		it("falls back to category-based status for other codes", () => {
			const error = createAppErrorFromCode("bad_request:api");
			expect(error.status).toBe(400);
		});
	});

	describe("options", () => {
		it("uses custom message when provided", () => {
			const error = createAppErrorFromCode("bad_request:api", {
				message: "Custom error message",
			});
			expect(error.message).toBe("Custom error message");
		});

		it("uses default message from error code when not provided", () => {
			const error = createAppErrorFromCode("bad_request:api");
			expect(error.message).toBeDefined();
			expect(error.message.length).toBeGreaterThan(0);
		});

		it("sets cause when provided", () => {
			const error = createAppErrorFromCode("bad_request:api", {
				cause: "Original error reason",
			});
			expect(error.cause).toBe("Original error reason");
		});

		it("sets details when provided", () => {
			const error = createAppErrorFromCode("bad_request:api", {
				details: { field: "email", value: "invalid" },
			});
			expect(error.details).toEqual({ field: "email", value: "invalid" });
		});

		it("uses custom status when provided", () => {
			const error = createAppErrorFromCode("bad_request:api", {
				status: 422,
			});
			expect(error.status).toBe(422);
		});

		it("uses statusFromCode when custom status not provided", () => {
			const error = createAppErrorFromCode("offline:chat");
			expect(error.status).toBe(503);
		});
	});

	describe("error code setting", () => {
		it("sets the error code on the AppError", () => {
			const error = createAppErrorFromCode("not_found:document");
			expect(error.code).toBe("not_found:document");
		});
	});
});
