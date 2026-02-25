import { describe, expect, it } from "vitest";
import { parseEnvFileKeys, serializeEnvValue } from "@/scripts/setup-env";

describe("parseEnvFileKeys", () => {
	it("extracts keys from env file contents", () => {
		const contents = [
			"# comment",
			"POSTGRES_URL=postgres://localhost/db",
			"AUTH_SECRET=super-secret",
			"export RESEND_API_KEY=abc123",
			"EMPTY_VALUE=",
			"",
			"   KV_REST_API_URL=https://redis.example.com",
		].join("\n");

		const keys = parseEnvFileKeys(contents);

		expect(Array.from(keys).sort()).toEqual([
			"AUTH_SECRET",
			"EMPTY_VALUE",
			"KV_REST_API_URL",
			"POSTGRES_URL",
			"RESEND_API_KEY",
		]);
	});

	it("ignores lines that are not key/value pairs", () => {
		const contents = [
			"just-some-text",
			"# another comment",
			"export",
			"=",
		].join("\n");

		const keys = parseEnvFileKeys(contents);

		expect(Array.from(keys)).toEqual([]);
	});
});

describe("serializeEnvValue", () => {
	it("returns raw value when quoting is unnecessary", () => {
		expect(serializeEnvValue("plainValue")).toBe("plainValue");
	});

	it("returns empty string for empty input", () => {
		expect(serializeEnvValue("")).toBe("");
	});

	it("quotes values that contain whitespace", () => {
		expect(serializeEnvValue("value with spaces")).toBe('"value with spaces"');
	});

	it("quotes values that contain #", () => {
		expect(serializeEnvValue("value#hash")).toBe('"value#hash"');
	});
});
