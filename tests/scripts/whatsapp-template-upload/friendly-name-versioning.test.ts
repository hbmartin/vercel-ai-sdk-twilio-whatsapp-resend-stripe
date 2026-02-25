import { describe, expect, it } from "vitest";
import { reserveFriendlyNameWithVersion } from "@/scripts/whatsapp-template-upload/friendly-name-versioning";

describe("reserveFriendlyNameWithVersion", () => {
	it("keeps unique names unchanged", () => {
		const reservedNames = new Set<string>();

		const result = reserveFriendlyNameWithVersion({
			friendlyName: "order_update",
			reservedNames,
		});

		expect(result).toEqual({
			friendlyName: "order_update",
			renamed: false,
		});
	});

	it("renames duplicate names with _v2 suffix", () => {
		const reservedNames = new Set<string>(["order_update"]);

		const result = reserveFriendlyNameWithVersion({
			friendlyName: "order_update",
			reservedNames,
		});

		expect(result).toEqual({
			friendlyName: "order_update_v2",
			renamed: true,
			warning:
				"Duplicate friendlyName 'order_update' renamed to 'order_update_v2'.",
		});
	});

	it("increments existing _vX suffixes", () => {
		const reservedNames = new Set<string>(["order_update_v3"]);

		const result = reserveFriendlyNameWithVersion({
			friendlyName: "order_update_v3",
			reservedNames,
		});

		expect(result.friendlyName).toBe("order_update_v4");
		expect(result.renamed).toBe(true);
	});

	it("skips occupied versions until a free name is found", () => {
		const reservedNames = new Set<string>([
			"order_update",
			"order_update_v2",
			"order_update_v3",
		]);

		const result = reserveFriendlyNameWithVersion({
			friendlyName: "order_update",
			reservedNames,
		});

		expect(result.friendlyName).toBe("order_update_v4");
		expect(reservedNames.has("order_update_v4")).toBe(true);
	});
});
