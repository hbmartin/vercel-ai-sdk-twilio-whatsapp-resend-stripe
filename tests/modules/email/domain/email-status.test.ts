import { describe, expect, it } from "vitest";
import {
	asEmailStatus,
	EMAIL_STATUSES,
	type EmailStatus,
} from "@/modules/email/domain";

describe("asEmailStatus", () => {
	it.each(EMAIL_STATUSES)('accepts valid status "%s"', (status) => {
		expect(asEmailStatus(status)).toBe(status);
	});

	it("returns the correct branded type", () => {
		const result: EmailStatus = asEmailStatus("sent");
		expect(result).toBe("sent");
	});

	it("throws IdValidationError for an invalid status", () => {
		expect(() => asEmailStatus("unknown_status")).toThrow(
			expect.objectContaining({
				name: "IdValidationError",
				code: "bad_request:id_validation",
			}),
		);
	});

	it("throws IdValidationError for an empty string", () => {
		expect(() => asEmailStatus("")).toThrow(
			expect.objectContaining({
				name: "IdValidationError",
			}),
		);
	});

	it("includes the invalid value in the error message", () => {
		expect(() => asEmailStatus("unknown_status")).toThrow(/unknown_status/);
	});
});
