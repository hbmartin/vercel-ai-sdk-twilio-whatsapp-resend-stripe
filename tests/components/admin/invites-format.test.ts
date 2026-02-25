import { describe, expect, it } from "vitest";
import { formatInvitePhone } from "@/components/admin/invites/invites-format";

describe("formatInvitePhone", () => {
	it("formats a valid US number in international format", () => {
		expect(formatInvitePhone("+12125551234")).toBe("+1 212 555 1234");
	});

	it("formats a valid UK number in international format", () => {
		expect(formatInvitePhone("+442071234567")).toBe("+44 20 7123 4567");
	});

	it("returns the original string for an unparseable value", () => {
		expect(formatInvitePhone("not-a-phone")).toBe("not-a-phone");
	});

	it("returns the original string for an empty value", () => {
		expect(formatInvitePhone("")).toBe("");
	});

	it("formats a number with E.164 prefix", () => {
		expect(formatInvitePhone("+61412345678")).toBe("+61 412 345 678");
	});
});
