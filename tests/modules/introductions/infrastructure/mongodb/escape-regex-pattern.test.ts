import { describe, expect, it } from "vitest";
import { escapeRegexPattern } from "@/modules/introductions/infrastructure/mongodb/escape-regex-pattern";

describe("escapeRegexPattern", () => {
	it("returns the same value when no regex metacharacters are present", () => {
		expect(escapeRegexPattern("Alice Johnson")).toBe("Alice Johnson");
	});

	it("escapes regex metacharacters", () => {
		expect(escapeRegexPattern("A.*(lice)?[x]+$")).toBe(
			"A\\.\\*\\(lice\\)\\?\\[x\\]\\+\\$",
		);
	});
});
