import { describe, expect, it } from "vitest";
import { InvalidMessageSourceError } from "@/modules/messages/domain/errors";

describe("modules/messages/domain/errors", () => {
	describe("InvalidMessageSourceError", () => {
		it("creates error with numeric value", () => {
			const error = new InvalidMessageSourceError(999);

			expect(error.name).toBe("InvalidMessageSourceError");
			expect(error.code).toBe("bad_request:invalid_message_source");
			expect(error.message).toBe("Invalid message source value: 999");
			expect(error.category).toBe("bad_request");
			expect(error.details).toEqual({ value: 999 });
			expect(error.status).toBe(400);
		});

		it("creates error with string value", () => {
			const error = new InvalidMessageSourceError("unknown");

			expect(error.name).toBe("InvalidMessageSourceError");
			expect(error.code).toBe("bad_request:invalid_message_source");
			expect(error.message).toBe("Invalid message source value: unknown");
			expect(error.category).toBe("bad_request");
			expect(error.details).toEqual({ value: "unknown" });
			expect(error.status).toBe(400);
		});

		it("creates error with zero value", () => {
			const error = new InvalidMessageSourceError(0);

			expect(error.message).toBe("Invalid message source value: 0");
			expect(error.details).toEqual({ value: 0 });
		});
	});
});
