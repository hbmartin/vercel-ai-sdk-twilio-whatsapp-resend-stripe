import { describe, expect, it } from "vitest";
import {
	assertRole,
	assertUIRole,
	isValidRole,
	isValidUIRole,
	mapMessageRecords,
	VALID_ROLES,
	VALID_UI_ROLES,
} from "@/modules/messages/domain/message";
import { MESSAGE_SOURCE_VALUES } from "@/modules/messages/domain/message-source";

describe("Message Domain - Role Types", () => {
	describe("VALID_ROLES", () => {
		it("contains all expected role values", () => {
			expect(VALID_ROLES).toEqual(["user", "assistant", "system", "tool"]);
		});
	});

	describe("VALID_UI_ROLES", () => {
		it("contains all expected UI role values", () => {
			expect(VALID_UI_ROLES).toEqual(["user", "assistant", "system"]);
		});

		it("does not include tool role", () => {
			expect(VALID_UI_ROLES).not.toContain("tool");
		});
	});

	describe("isValidRole", () => {
		it.each([
			"user",
			"assistant",
			"system",
			"tool",
		])("returns true for valid role: %s", (role) => {
			expect(isValidRole(role)).toBe(true);
		});

		it.each([
			"invalid",
			"admin",
			"moderator",
			"",
			"USER",
			"ASSISTANT",
		])("returns false for invalid role: %s", (role) => {
			expect(isValidRole(role)).toBe(false);
		});

		it("returns false for non-string values", () => {
			expect(isValidRole(null)).toBe(false);
			expect(isValidRole(undefined)).toBe(false);
			expect(isValidRole(123)).toBe(false);
			expect(isValidRole({})).toBe(false);
			expect(isValidRole([])).toBe(false);
		});
	});

	describe("isValidUIRole", () => {
		it.each([
			"user",
			"assistant",
			"system",
		])("returns true for valid UI role: %s", (role) => {
			expect(isValidUIRole(role)).toBe(true);
		});

		it("returns false for tool role", () => {
			expect(isValidUIRole("tool")).toBe(false);
		});

		it.each([
			"invalid",
			"admin",
			"moderator",
			"",
			"USER",
		])("returns false for invalid role: %s", (role) => {
			expect(isValidUIRole(role)).toBe(false);
		});

		it("returns false for non-string values", () => {
			expect(isValidUIRole(null)).toBe(false);
			expect(isValidUIRole(undefined)).toBe(false);
			expect(isValidUIRole(123)).toBe(false);
		});
	});

	describe("assertRole", () => {
		it.each([
			"user",
			"assistant",
			"system",
			"tool",
		])("returns the role for valid input: %s", (role) => {
			expect(assertRole(role)).toBe(role);
		});

		it("throws error for invalid role", () => {
			expect(() => assertRole("invalid")).toThrow(
				"Invalid role: invalid. Must be one of: user, assistant, system, tool",
			);
		});

		it("throws error for non-string values", () => {
			expect(() => assertRole(null)).toThrow("Invalid role: null");
			expect(() => assertRole(undefined)).toThrow("Invalid role: undefined");
			expect(() => assertRole(123)).toThrow("Invalid role: 123");
		});
	});

	describe("assertUIRole", () => {
		it.each([
			"user",
			"assistant",
			"system",
		])("returns the role for valid UI input: %s", (role) => {
			expect(assertUIRole(role)).toBe(role);
		});

		it("throws error for tool role", () => {
			expect(() => assertUIRole("tool")).toThrow(
				"Invalid UI role: tool. Must be one of: user, assistant, system",
			);
		});

		it("throws error for invalid role", () => {
			expect(() => assertUIRole("invalid")).toThrow(
				"Invalid UI role: invalid. Must be one of: user, assistant, system",
			);
		});

		it("throws error for non-string values", () => {
			expect(() => assertUIRole(null)).toThrow("Invalid UI role: null");
			expect(() => assertUIRole(undefined)).toThrow(
				"Invalid UI role: undefined",
			);
		});
	});

	describe("mapMessageRecords", () => {
		it("maps valid records and skips null entries", () => {
			const createdAt = new Date("2024-01-01T00:00:00.000Z");
			const record = {
				id: "message-1",
				chatId: "chat-1",
				role: "user",
				source: MESSAGE_SOURCE_VALUES.whatsapp,
				parts: ["hello"],
				attachments: [],
				metadata: { source: "test" },
				createdAt,
			};

			const messages = mapMessageRecords([record, null]);

			expect(messages).toHaveLength(1);
			expect(messages[0]).toMatchObject({
				id: "message-1",
				chatId: "chat-1",
				role: "user",
				source: MESSAGE_SOURCE_VALUES.whatsapp,
				parts: ["hello"],
				attachments: [],
				metadata: { source: "test" },
				createdAt,
			});
		});

		it("returns an empty array when no records are provided", () => {
			expect(mapMessageRecords([])).toEqual([]);
			expect(mapMessageRecords([null, null])).toEqual([]);
		});

		it("throws for invalid source value", () => {
			const record = {
				id: "message-1",
				chatId: "chat-1",
				role: "user",
				source: 999,
				parts: [],
				attachments: [],
				metadata: null,
				createdAt: new Date(),
			};

			expect(() => mapMessageRecords([record])).toThrow(
				"Invalid message source value: 999",
			);
		});
	});
});
