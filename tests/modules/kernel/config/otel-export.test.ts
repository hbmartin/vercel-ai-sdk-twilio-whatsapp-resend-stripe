import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/kernel/config/otel-export", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	afterEach(() => {
		delete process.env["OTEL_SECONDARY_EXPORTER_ENDPOINT"];
		delete process.env["OTEL_SECONDARY_EXPORTER_HEADERS"];
	});

	it("returns undefined when secondary endpoint is not configured", async () => {
		const { getSecondaryOtelExporterConfig } = await import(
			"@/modules/kernel/config/otel-export"
		);

		expect(getSecondaryOtelExporterConfig()).toBeUndefined();
	});

	it("returns parsed endpoint and headers when configured", async () => {
		process.env["OTEL_SECONDARY_EXPORTER_ENDPOINT"] =
			"https://otel.secondary.example/v1/traces";
		process.env["OTEL_SECONDARY_EXPORTER_HEADERS"] =
			"x-api-key=abc123, x-env=prod";

		const { getSecondaryOtelExporterConfig } = await import(
			"@/modules/kernel/config/otel-export"
		);

		expect(getSecondaryOtelExporterConfig()).toEqual({
			endpoint: "https://otel.secondary.example/v1/traces",
			headers: {
				"x-api-key": "abc123",
				"x-env": "prod",
			},
		});
	});

	it("ignores malformed header segments", async () => {
		const { parseSecondaryOtelExporterHeaders } = await import(
			"@/modules/kernel/config/otel-export"
		);

		expect(
			parseSecondaryOtelExporterHeaders(
				"x-api-key=abc,missing,=empty-key,blank=,another=value=with=equals",
			),
		).toEqual({
			"x-api-key": "abc",
			another: "value=with=equals",
		});
	});
});
