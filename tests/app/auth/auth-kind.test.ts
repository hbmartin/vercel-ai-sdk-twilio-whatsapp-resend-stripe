import { describe, expect, it } from "vitest";
import { parseAuthTokenPayload } from "@/app/(auth)/auth-kind";

describe("auth-kind", () => {
	it("returns id and kind when token.kind is present", () => {
		const result = parseAuthTokenPayload({
			id: "user-1",
			kind: "external",
		});

		expect(result).toEqual({ id: "user-1", kind: "external" });
	});

	it("prefers token.kind over legacy type", () => {
		const result = parseAuthTokenPayload({
			id: "user-2",
			kind: "internal",
			type: "external",
		});

		expect(result).toEqual({ id: "user-2", kind: "internal" });
	});

	it("maps legacy regular type to internal kind", () => {
		const result = parseAuthTokenPayload({
			id: "user-3",
			type: "regular",
		});

		expect(result).toEqual({ id: "user-3", kind: "internal" });
	});

	it("maps legacy external type to external kind", () => {
		const result = parseAuthTokenPayload({
			id: "user-4",
			type: "external",
		});

		expect(result).toEqual({ id: "user-4", kind: "external" });
	});

	it("falls back to token.sub for id", () => {
		const result = parseAuthTokenPayload({
			sub: "user-sub",
			type: "regular",
		});

		expect(result).toEqual({ id: "user-sub", kind: "internal" });
	});

	it("returns only id when kind and type are invalid", () => {
		const result = parseAuthTokenPayload({
			id: "user-5",
			kind: "invalid",
			type: "unknown",
		});

		expect(result).toEqual({ id: "user-5" });
	});
});
