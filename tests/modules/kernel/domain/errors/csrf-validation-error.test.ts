import { describe, expect, it } from "vitest";
import { CsrfValidationError } from "@/modules/kernel/domain/errors";

describe("CsrfValidationError", () => {
	it("creates error with default message and code", () => {
		const error = new CsrfValidationError();

		expect(error.name).toBe("CsrfValidationError");
		expect(error.code).toBe("forbidden:api");
		expect(error.category).toBe("forbidden");
		expect(error.message).toBe("CSRF validation failed.");
	});

	it("includes details when provided", () => {
		const error = new CsrfValidationError({ reason: "token_missing" });

		expect(error.details).toEqual({ reason: "token_missing" });
	});
});
