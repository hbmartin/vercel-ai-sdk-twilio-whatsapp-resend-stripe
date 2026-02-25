import { describe, expect, it } from "vitest";
import { createMongoObjectIdFromHex } from "@/modules/kernel/infrastructure/mongodb/object-id";

describe("createMongoObjectIdFromHex", () => {
	it("returns ObjectId for valid 24-char hex string", () => {
		const id = "65f1a5b2c3d4e5f607182940";

		const objectId = createMongoObjectIdFromHex(id);

		expect(objectId?.toHexString()).toBe(id);
	});

	it("returns undefined for non-hex ID strings", () => {
		expect(createMongoObjectIdFromHex("not-a-valid-object-id")).toBeUndefined();
	});

	it("returns undefined for hex strings with invalid length", () => {
		expect(
			createMongoObjectIdFromHex("65f1a5b2c3d4e5f60718294"),
		).toBeUndefined();
	});
});
