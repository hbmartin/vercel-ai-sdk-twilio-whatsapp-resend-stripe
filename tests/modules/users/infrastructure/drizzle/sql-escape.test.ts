import { describe, expect, it } from "vitest";
import { escapeLikePattern } from "@/modules/kernel/infrastructure/db/sql/escape-like-pattern";

describe("escapeLikePattern", () => {
	it("returns empty string unchanged", () => {
		expect(escapeLikePattern("")).toBe("");
	});

	it("returns string without metacharacters unchanged", () => {
		expect(escapeLikePattern("hello world")).toBe("hello world");
		expect(escapeLikePattern("test@example.com")).toBe("test@example.com");
		expect(escapeLikePattern("+1234567890")).toBe("+1234567890");
	});

	it("escapes percent sign", () => {
		expect(escapeLikePattern("%")).toBe("\\%");
		expect(escapeLikePattern("100%")).toBe("100\\%");
		expect(escapeLikePattern("%match%")).toBe("\\%match\\%");
	});

	it("escapes underscore", () => {
		expect(escapeLikePattern("_")).toBe("\\_");
		expect(escapeLikePattern("user_name")).toBe("user\\_name");
		expect(escapeLikePattern("__double__")).toBe("\\_\\_double\\_\\_");
	});

	it("escapes backslash", () => {
		expect(escapeLikePattern("\\")).toBe("\\\\");
		expect(escapeLikePattern("path\\to\\file")).toBe("path\\\\to\\\\file");
	});

	it("escapes multiple metacharacters in same string", () => {
		expect(escapeLikePattern("100%_discount")).toBe("100\\%\\_discount");
		expect(escapeLikePattern("%_\\")).toBe("\\%\\_\\\\");
	});

	it("escapes backslash before other metacharacters correctly", () => {
		expect(escapeLikePattern("\\%")).toBe("\\\\\\%");
		expect(escapeLikePattern("\\_")).toBe("\\\\\\_");
	});

	it("handles realistic search inputs", () => {
		expect(escapeLikePattern("john_doe")).toBe("john\\_doe");
		expect(escapeLikePattern("50% off")).toBe("50\\% off");
		expect(escapeLikePattern("C:\\Users")).toBe("C:\\\\Users");
	});
});
