import type { Span } from "@opentelemetry/api";
import { describe, expect, it, vi } from "vitest";
import {
	recordSpanException,
	toRecordableException,
} from "@/modules/kernel/observability";

describe("modules/kernel/observability/exception-utils", () => {
	describe("toRecordableException", () => {
		it("returns the original Error when passed an Error", () => {
			const error = new Error("test error");
			const result = toRecordableException(error);
			expect(result).toBe(error);
		});

		it("wraps a string into an UnknownExceptionError", () => {
			const result = toRecordableException("string error");
			expect(result).toBeInstanceOf(Error);
			expect(result.name).toBe("UnknownExceptionError");
			expect(result.message).toBe("string error");
		});

		it("wraps a number into an UnknownExceptionError", () => {
			const result = toRecordableException(42);
			expect(result).toBeInstanceOf(Error);
			expect(result.name).toBe("UnknownExceptionError");
			expect(result.message).toBe("42");
		});

		it("wraps null into an UnknownExceptionError", () => {
			const result = toRecordableException(null);
			expect(result).toBeInstanceOf(Error);
			expect(result.name).toBe("UnknownExceptionError");
			expect(result.message).toBe("null");
		});

		it("wraps undefined into an UnknownExceptionError", () => {
			const result = toRecordableException(undefined);
			expect(result).toBeInstanceOf(Error);
			expect(result.name).toBe("UnknownExceptionError");
			expect(result.message).toBe("undefined");
		});

		it("wraps an object into an UnknownExceptionError", () => {
			const obj = { code: "ERR_001", details: "something failed" };
			const result = toRecordableException(obj);
			expect(result).toBeInstanceOf(Error);
			expect(result.name).toBe("UnknownExceptionError");
			expect(result.message).toBe("[object Object]");
		});

		it("preserves the original value as cause in wrapped errors", () => {
			const originalValue = { code: "ERR_001" };
			const result = toRecordableException(originalValue);
			expect(result.cause).toBe(originalValue);
		});

		it("returns subclasses of Error unchanged", () => {
			class CustomError extends Error {
				constructor() {
					super("custom");
					this.name = "CustomError";
				}
			}
			const error = new CustomError();
			const result = toRecordableException(error);
			expect(result).toBe(error);
		});
	});

	describe("recordSpanException", () => {
		it("calls span.recordException with the error when passed an Error", () => {
			const mockSpan: Partial<Span> = {
				recordException: vi.fn(),
			};
			const error = new Error("test error");

			recordSpanException(mockSpan as Span, error);

			expect(mockSpan.recordException).toHaveBeenCalledWith(error);
		});

		it("wraps non-Error values before recording", () => {
			const mockSpan: Partial<Span> = {
				recordException: vi.fn(),
			};

			recordSpanException(mockSpan as Span, "string error");

			expect(mockSpan.recordException).toHaveBeenCalledTimes(1);
			const recordedArg = (mockSpan.recordException as ReturnType<typeof vi.fn>)
				.mock.calls[0][0];
			expect(recordedArg).toBeInstanceOf(Error);
			expect(recordedArg.name).toBe("UnknownExceptionError");
			expect(recordedArg.message).toBe("string error");
		});
	});
});
