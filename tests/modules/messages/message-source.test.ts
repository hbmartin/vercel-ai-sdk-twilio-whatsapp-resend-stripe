import { describe, expect, it } from "vitest";
import {
	asMessageSourceValue,
	MESSAGE_SOURCE_LABELS,
	MESSAGE_SOURCE_VALUES,
	messageSourceToLabel,
	parseMessageSource,
	parseMessageSourceLabel,
} from "@/modules/messages/domain/message-source";

describe("modules/messages/domain/message-source", () => {
	describe("MESSAGE_SOURCE_VALUES", () => {
		it("contains all expected source values", () => {
			expect(MESSAGE_SOURCE_VALUES).toEqual({
				admin: 1,
				ai: 2,
				sms: 3,
				whatsapp: 4,
			});
		});
	});

	describe("MESSAGE_SOURCE_LABELS", () => {
		it("contains all expected source labels", () => {
			expect(MESSAGE_SOURCE_LABELS).toEqual({
				1: "admin",
				2: "ai",
				3: "sms",
				4: "whatsapp",
			});
		});
	});

	describe("parseMessageSource", () => {
		it.each([
			["admin", MESSAGE_SOURCE_VALUES.admin],
			["ai", MESSAGE_SOURCE_VALUES.ai],
			["sms", MESSAGE_SOURCE_VALUES.sms],
			["whatsapp", MESSAGE_SOURCE_VALUES.whatsapp],
			["twilio:whatsapp", MESSAGE_SOURCE_VALUES.whatsapp],
		])("parses '%s' to %d", (input, expected) => {
			expect(parseMessageSource(input)).toBe(expected);
		});

		it("returns undefined for unknown source", () => {
			expect(parseMessageSource("unknown")).toBeUndefined();
			expect(parseMessageSource("")).toBeUndefined();
		});
	});

	describe("messageSourceToLabel", () => {
		it.each([
			[MESSAGE_SOURCE_VALUES.admin, "admin"],
			[MESSAGE_SOURCE_VALUES.ai, "ai"],
			[MESSAGE_SOURCE_VALUES.sms, "sms"],
			[MESSAGE_SOURCE_VALUES.whatsapp, "whatsapp"],
		])("converts %d to '%s'", (value, expected) => {
			expect(messageSourceToLabel(value)).toBe(expected);
		});
	});

	describe("asMessageSourceValue", () => {
		it.each([
			[MESSAGE_SOURCE_VALUES.admin, MESSAGE_SOURCE_VALUES.admin],
			[MESSAGE_SOURCE_VALUES.ai, MESSAGE_SOURCE_VALUES.ai],
			[MESSAGE_SOURCE_VALUES.sms, MESSAGE_SOURCE_VALUES.sms],
			[MESSAGE_SOURCE_VALUES.whatsapp, MESSAGE_SOURCE_VALUES.whatsapp],
		])("converts valid value %d", (input, expected) => {
			expect(asMessageSourceValue(input)).toBe(expected);
		});

		it("throws InvalidMessageSourceError for invalid value", () => {
			expect(() => asMessageSourceValue(999)).toThrow(
				"Invalid message source value: 999",
			);
			expect(() => asMessageSourceValue(0)).toThrow(
				"Invalid message source value: 0",
			);
		});

		it("thrown error has correct properties", () => {
			expect(() => asMessageSourceValue(999)).toThrowError(
				expect.objectContaining({
					name: "InvalidMessageSourceError",
					code: "bad_request:invalid_message_source",
					category: "bad_request",
					details: { value: 999 },
				}),
			);
		});
	});

	describe("parseMessageSourceLabel", () => {
		it.each([
			"admin",
			"ai",
			"sms",
			"whatsapp",
		])("parses valid label '%s'", (label) => {
			expect(parseMessageSourceLabel(label)).toBe(label);
		});

		it("returns undefined for invalid label", () => {
			expect(parseMessageSourceLabel("unknown")).toBeUndefined();
			expect(parseMessageSourceLabel("twilio:whatsapp")).toBeUndefined();
			expect(parseMessageSourceLabel(123)).toBeUndefined();
			expect(parseMessageSourceLabel(null)).toBeUndefined();
		});
	});
});
