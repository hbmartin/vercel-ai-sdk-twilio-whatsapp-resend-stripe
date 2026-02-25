import { describe, expect, it } from "vitest";
import {
	AppError,
	createDatabaseError,
	DatabaseError,
	isAppError,
} from "@/modules/kernel/domain/errors";

describe("AppError", () => {
	it("uses default status for category", () => {
		const error = new AppError({
			code: "test.error",
			message: "Not allowed",
			category: "forbidden",
		});

		expect(error.status).toBe(403);
		expect(error.code).toBe("test.error");
		expect(error.category).toBe("forbidden");
	});

	it("accepts an explicit status override", () => {
		const error = new AppError({
			code: "test.error",
			message: "Custom",
			category: "system",
			status: 418,
		});

		expect(error.status).toBe(418);
	});
});

describe("DatabaseError", () => {
	it("captures operation and cause", () => {
		const error = new DatabaseError({
			operation: "fetch user",
			cause: "timeout",
		});

		expect(error.code).toBe("database.error");
		expect(error.operation).toBe("fetch user");
		expect(error.cause).toBe("timeout");
		// category is inherited from AppError
		expect(error.status).toBe(500);
	});

	it("creates database errors with context", () => {
		const error = createDatabaseError("save user", new Error("boom"), {
			userId: "user-1",
		});

		expect(error.operation).toBe("save user");
		expect(error.cause).toBe("boom");
		expect(error.details).toEqual({ userId: "user-1" });
	});
});

describe("isAppError", () => {
	it("detects AppError instances", () => {
		const error = new AppError({
			code: "test.error",
			message: "oops",
			category: "bad_request",
		});

		expect(isAppError(error)).toBe(true);
		expect(isAppError(new Error("nope"))).toBe(false);
	});
});
