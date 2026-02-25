import { describe, expect, it } from "vitest";
import { parseTemplateCsvRows } from "@/scripts/whatsapp-template-upload/csv-parser";

describe("parseTemplateCsvRows", () => {
	it("parses basic CSV rows", () => {
		const csv = [
			"friendlyName,language,category,body",
			"order_update,en,UTILITY,Your order {{1}} is ready",
		].join("\n");

		const rows = parseTemplateCsvRows(csv);

		expect(rows).toEqual([
			{
				rowNumber: 2,
				row: {
					friendlyName: "order_update",
					language: "en",
					category: "UTILITY",
					body: "Your order {{1}} is ready",
				},
			},
		]);
	});

	it("parses quoted fields with commas and newlines", () => {
		const csv = [
			"friendlyName,language,category,body",
			'promo_offer,en,MARKETING,"Hello, {{customer_name}}\nThis includes commas, too"',
		].join("\n");

		const rows = parseTemplateCsvRows(csv);

		expect(rows[0]?.row.body).toBe(
			"Hello, {{customer_name}}\nThis includes commas, too",
		);
	});

	it("parses escaped quotes in quoted fields", () => {
		const csv = [
			"friendlyName,language,category,body",
			'quote_test,en,UTILITY,"Say ""hello"" to {{customer_name}}"',
		].join("\n");

		const rows = parseTemplateCsvRows(csv);

		expect(rows[0]?.row.body).toBe('Say "hello" to {{customer_name}}');
	});

	it("throws for mismatched column counts", () => {
		const csv = [
			"friendlyName,language,category,body",
			"name_one,en,UTILITY",
		].join("\n");

		expect(() => parseTemplateCsvRows(csv)).toThrow(
			"expected 4 column(s) but found 3",
		);
	});

	it("throws for unclosed quoted fields", () => {
		const csv = [
			"friendlyName,language,category,body",
			'name_one,en,UTILITY,"unfinished body',
		].join("\n");

		expect(() => parseTemplateCsvRows(csv)).toThrow("unclosed quoted field");
	});
});
