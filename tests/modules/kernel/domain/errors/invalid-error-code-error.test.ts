import { describe, expect, it } from "vitest";
import { InvalidErrorCodeError } from "@/modules/kernel/domain/errors";

describe("InvalidErrorCodeError", () => {
	it("creates error with invalid error code details", () => {
		const error = new InvalidErrorCodeError("bad_code");

		expect(error.name).toBe("InvalidErrorCodeError");
		expect(error.code).toBe("bad_request:api");
		expect(error.category).toBe("bad_request");
		expect(error.message).toBe("Invalid error code: bad_code");
		expect(error.details).toEqual({ errorCode: "bad_code" });
	});
});
