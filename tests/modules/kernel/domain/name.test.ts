import { describe, expect, it } from "vitest";
import {
	getNameFromEmail,
	toUserName,
	type UserName,
	userNameSchema,
} from "@/modules/kernel/domain/name";

describe("userNameSchema", () => {
	it("creates a UserName from a valid string", () => {
		const result = userNameSchema.parse("John Doe");
		expect(result).toBe("John Doe");
	});

	it("trims whitespace from name", () => {
		const result = userNameSchema.parse("  John Doe  ");
		expect(result).toBe("John Doe");
	});

	it("rejects empty string", () => {
		expect(() => userNameSchema.parse("")).toThrow();
	});

	it("rejects whitespace-only string", () => {
		expect(() => userNameSchema.parse("   ")).toThrow();
	});

	it("preserves internal whitespace", () => {
		const result = userNameSchema.parse("John  Doe");
		expect(result).toBe("John  Doe");
	});
});

describe("toUserName", () => {
	it("creates a UserName from a valid string", () => {
		const result = toUserName("Jane Smith");
		expect(result).toBe("Jane Smith");
	});

	it("trims whitespace from name", () => {
		const result = toUserName("  Jane Smith  ");
		expect(result).toBe("Jane Smith");
	});

	it("throws ValidationError for empty string", () => {
		expect(() => toUserName("")).toThrow(/empty or whitespace/);
	});

	it("throws ValidationError for whitespace-only string", () => {
		expect(() => toUserName("   ")).toThrow(/empty or whitespace/);
	});
});

describe("getNameFromEmail", () => {
	it("extracts name from email username", () => {
		const result = getNameFromEmail("john.doe@example.com");
		expect(result).toBe("John Doe");
	});

	it("capitalizes single word username", () => {
		const result = getNameFromEmail("admin@example.com");
		expect(result).toBe("Admin");
	});

	it("handles email without dots in username", () => {
		const result = getNameFromEmail("johndoe@example.com");
		expect(result).toBe("Johndoe");
	});

	it("handles multiple dots in username", () => {
		const result = getNameFromEmail("john.middle.doe@example.com");
		expect(result).toBe("John Middle Doe");
	});

	it("handles edge case with empty username part", () => {
		const result = getNameFromEmail("@example.com");
		expect(result).toBe("@example Com");
	});

	it("handles malformed email (no @ symbol)", () => {
		const result = getNameFromEmail("not-an-email");
		expect(result).toBe("Not-an-email");
	});
});

describe("Type safety", () => {
	it("UserName is compatible with string at runtime", () => {
		const userName: UserName = toUserName("Test User");
		const asString: string = userName;

		expect(asString).toBe("Test User");
		expect(typeof userName).toBe("string");
	});

	it("preserves string operations", () => {
		const userName = toUserName("Test User");

		expect(userName.startsWith("Test")).toBe(true);
		expect(userName.length).toBe(9);
		expect(userName.toUpperCase()).toBe("TEST USER");
	});

	it("can be compared as strings", () => {
		const name1 = toUserName("Alice");
		const name2 = toUserName("Alice");
		const name3 = toUserName("Bob");

		expect(name1).toBe(name2);
		expect(name1).not.toBe(name3);
	});
});
