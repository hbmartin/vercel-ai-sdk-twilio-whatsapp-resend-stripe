import { describe, expect, it } from "vitest";
import { parseTemplateJsonRows } from "@/scripts/whatsapp-template-upload/json-parser";

describe("parseTemplateJsonRows", () => {
	it("parses array rows with row numbers", () => {
		const content = JSON.stringify([
			{ friendlyName: "first" },
			{ friendlyName: "second" },
		]);

		const rows = parseTemplateJsonRows(content);

		expect(rows).toEqual([
			{ rowNumber: 1, row: { friendlyName: "first" } },
			{ rowNumber: 2, row: { friendlyName: "second" } },
		]);
	});

	it("throws on invalid JSON", () => {
		expect(() => parseTemplateJsonRows("{")).toThrow("invalid JSON syntax");
	});

	it("throws when top-level value is not an array", () => {
		expect(() => parseTemplateJsonRows('{"friendlyName":"x"}')).toThrow(
			"top-level value must be an array",
		);
	});
});
