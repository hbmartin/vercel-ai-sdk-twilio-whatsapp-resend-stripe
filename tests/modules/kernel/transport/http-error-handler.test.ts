import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAppErrorFromCode } from "@/modules/kernel/domain/errors/error-code";
import { handleHttpErrors } from "@/modules/kernel/transport";

const { mockLoggerError } = vi.hoisted(() => ({
	mockLoggerError: vi.fn(),
}));

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: () => ({
		error: mockLoggerError,
	}),
	getRequestContext: () => undefined,
}));

describe("handleHttpErrors", () => {
	beforeEach(() => {
		mockLoggerError.mockClear();
	});

	it("returns the handler response", async () => {
		const response = new Response("ok", { status: 200 });

		const result = await handleHttpErrors(() => response);

		expect(result).toBe(response);
		expect(mockLoggerError).not.toHaveBeenCalled();
	});

	it("maps thrown errors using the kernel mapper", async () => {
		const error = createAppErrorFromCode("bad_request:api", {
			message: "Invalid input",
		});

		const result = await handleHttpErrors(() => {
			throw error;
		});

		expect(result.status).toBe(400);
		const body = await result.json();
		expect(body.code).toBe("bad_request:api");
		expect(body.message).toBe("Invalid input");
	});

	it("returns 500 for non-AppError throws", async () => {
		const result = await handleHttpErrors(() => {
			throw new Error("Something went wrong");
		});

		expect(result.status).toBe(500);
	});

	it("logs error with correct fields when Error is thrown", async () => {
		const error = new Error("Test error message");

		await handleHttpErrors(() => {
			throw error;
		});

		expect(mockLoggerError).toHaveBeenCalledWith({
			event: "http.request.error",
			error: "Test error message",
			exception: error,
		});
	});

	it("logs error with string conversion for non-Error throws", async () => {
		await handleHttpErrors(() => {
			throw "string error";
		});

		expect(mockLoggerError).toHaveBeenCalledWith({
			event: "http.request.error",
			error: "string error",
			exception: undefined,
		});
	});

	it("maps async rejections with AppError to appropriate status", async () => {
		const error = createAppErrorFromCode("bad_request:api", {
			message: "Async validation failed",
		});

		const result = await handleHttpErrors(async () => {
			throw error;
		});

		expect(result.status).toBe(400);
		const body = await result.json();
		expect(body.code).toBe("bad_request:api");
		expect(body.message).toBe("Async validation failed");
	});
});
