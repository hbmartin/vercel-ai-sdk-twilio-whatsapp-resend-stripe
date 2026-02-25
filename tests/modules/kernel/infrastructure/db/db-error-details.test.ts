import { describe, expect, it } from "vitest";
import {
	extractDatabaseErrorDetails,
	getConstraintName,
	getErrorDetail,
	isUniqueConstraintViolation,
	withDatabaseErrorDetails,
} from "@/modules/kernel/infrastructure/db/db-error-details";

class FakeDbError extends Error {
	code?: string | undefined;
	detail?: string | undefined;
	constraint?: string | undefined;
	constructor(
		message: string,
		params: {
			code?: string | undefined;
			detail?: string | undefined;
			constraint?: string | undefined;
		},
	) {
		super(message);
		this.name = "FakeDbError";
		this.code = params.code;
		this.detail = params.detail;
		this.constraint = params.constraint;
	}
}

describe("extractDatabaseErrorDetails", () => {
	it("returns details for Error with db fields", () => {
		const error = new FakeDbError("constraint violation", {
			code: "23505",
			detail: "Key (messageSid) already exists.",
			constraint: "WebhookLog_messageSid_unique",
		});

		const details = extractDatabaseErrorDetails(error);

		expect(details).toEqual({
			name: "FakeDbError",
			message: "constraint violation",
			code: "23505",
			detail: "Key (messageSid) already exists.",
			constraint: "WebhookLog_messageSid_unique",
		});
	});

	it("returns details for non-Error records", () => {
		const error = {
			code: "42P01",
			detail: 'relation "WebhookLog" does not exist',
		};

		const details = extractDatabaseErrorDetails(error);

		expect(details).toEqual({
			code: "42P01",
			detail: 'relation "WebhookLog" does not exist',
			constraint: undefined,
		});
	});

	it("returns name and message for plain-object errors with those properties", () => {
		const error = {
			name: "CustomDbError",
			message: "Connection refused",
			code: "ECONNREFUSED",
		};

		const details = extractDatabaseErrorDetails(error);

		expect(details).toEqual({
			name: "CustomDbError",
			message: "Connection refused",
			code: "ECONNREFUSED",
			detail: undefined,
			constraint: undefined,
		});
	});

	it("returns name and message for plain-object errors without db fields", () => {
		const error = {
			name: "PlainError",
			message: "Something went wrong",
		};

		const details = extractDatabaseErrorDetails(error);

		expect(details).toEqual({
			name: "PlainError",
			message: "Something went wrong",
			code: undefined,
			detail: undefined,
			constraint: undefined,
		});
	});

	it("captures db fields from error cause when available", () => {
		const cause = new FakeDbError("duplicate key", {
			code: "23505",
			detail: "Key (userId) already exists.",
			constraint: "Chat_userId_unique",
		});
		const error = new Error("Failed query");
		Object.assign(error, { cause });

		const details = extractDatabaseErrorDetails(error);

		expect(details).toEqual({
			name: "Error",
			message: "Failed query",
			code: "23505",
			detail: "Key (userId) already exists.",
			constraint: "Chat_userId_unique",
			cause: "duplicate key",
		});
	});

	it("returns undefined when no details are present", () => {
		expect(extractDatabaseErrorDetails("nope")).toBeUndefined();
	});
});

describe("withDatabaseErrorDetails", () => {
	it("merges db error details into existing details", () => {
		const error = new FakeDbError("timeout", { code: "57014" });
		const details = withDatabaseErrorDetails({ userId: "u1" }, error);

		expect(details).toEqual({
			userId: "u1",
			dbError: {
				name: "FakeDbError",
				message: "timeout",
				code: "57014",
				detail: undefined,
				constraint: undefined,
			},
		});
	});

	it("returns original details when no db details exist", () => {
		const details = withDatabaseErrorDetails({ chatId: "c1" }, "nope");

		expect(details).toEqual({ chatId: "c1" });
	});
});

describe("isUniqueConstraintViolation", () => {
	it("returns true for error with code 23505", () => {
		const error = new FakeDbError("unique violation", { code: "23505" });

		expect(isUniqueConstraintViolation(error)).toBe(true);
	});

	it("returns true for plain object with code 23505", () => {
		const error = { code: "23505", message: "duplicate" };

		expect(isUniqueConstraintViolation(error)).toBe(true);
	});

	it("returns false for error with different code", () => {
		const error = new FakeDbError("other error", { code: "42P01" });

		expect(isUniqueConstraintViolation(error)).toBe(false);
	});

	it("returns false for null", () => {
		expect(isUniqueConstraintViolation(null)).toBe(false);
	});

	it("returns false for undefined", () => {
		expect(isUniqueConstraintViolation(undefined)).toBe(false);
	});

	it("returns false for string", () => {
		expect(isUniqueConstraintViolation("23505")).toBe(false);
	});

	it("returns false for number", () => {
		expect(isUniqueConstraintViolation(23_505)).toBe(false);
	});

	it("returns false for object without code", () => {
		expect(isUniqueConstraintViolation({ message: "error" })).toBe(false);
	});

	it("returns false for object with non-string code", () => {
		expect(isUniqueConstraintViolation({ code: 23_505 })).toBe(false);
	});
});

describe("getConstraintName", () => {
	it("returns constraint name from error with constraint property", () => {
		const error = new FakeDbError("unique violation", {
			code: "23505",
			constraint: "User_email_unique",
		});

		expect(getConstraintName(error)).toBe("User_email_unique");
	});

	it("returns constraint name from plain object with constraint property", () => {
		const error = { constraint: "User_phone_unique", code: "23505" };

		expect(getConstraintName(error)).toBe("User_phone_unique");
	});

	it("returns undefined for error without constraint property", () => {
		const error = new FakeDbError("unique violation", { code: "23505" });

		expect(getConstraintName(error)).toBeUndefined();
	});

	it("returns undefined for null", () => {
		expect(getConstraintName(null)).toBeUndefined();
	});

	it("returns undefined for undefined", () => {
		expect(getConstraintName(undefined)).toBeUndefined();
	});

	it("returns undefined for string", () => {
		expect(getConstraintName("User_email_unique")).toBeUndefined();
	});

	it("returns undefined for object with non-string constraint", () => {
		expect(getConstraintName({ constraint: 123 })).toBeUndefined();
	});
});

describe("getErrorDetail", () => {
	it("returns detail from error with detail property", () => {
		const error = new FakeDbError("unique violation", {
			code: "23505",
			detail: "Key (email)=(test@example.com) already exists.",
		});

		expect(getErrorDetail(error)).toBe(
			"Key (email)=(test@example.com) already exists.",
		);
	});

	it("returns detail from plain object with detail property", () => {
		const error = {
			detail: "Key (phone)=(+15551234567) already exists.",
			code: "23505",
		};

		expect(getErrorDetail(error)).toBe(
			"Key (phone)=(+15551234567) already exists.",
		);
	});

	it("returns undefined for error without detail property", () => {
		const error = new FakeDbError("unique violation", { code: "23505" });

		expect(getErrorDetail(error)).toBeUndefined();
	});

	it("returns undefined for null", () => {
		expect(getErrorDetail(null)).toBeUndefined();
	});

	it("returns undefined for undefined", () => {
		expect(getErrorDetail(undefined)).toBeUndefined();
	});

	it("returns undefined for string", () => {
		expect(getErrorDetail("some detail")).toBeUndefined();
	});

	it("returns undefined for object with non-string detail", () => {
		expect(getErrorDetail({ detail: 123 })).toBeUndefined();
	});
});
