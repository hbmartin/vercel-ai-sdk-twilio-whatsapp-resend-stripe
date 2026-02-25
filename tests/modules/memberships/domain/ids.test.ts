import { describe, expect, it } from "vitest";
import { IdValidationError } from "@/modules/kernel/domain/errors";
import {
	asInviteId,
	asInviteToken,
	type InviteId,
	type InviteToken,
} from "@/modules/memberships/domain/ids";

describe("InviteId", () => {
	it("creates an InviteId from a non-empty string", () => {
		const id = asInviteId("invite-123");

		expect(id).toBe("invite-123");
		expect(typeof id).toBe("string");
	});

	it("throws for empty string", () => {
		expect(() => asInviteId("")).toThrow(IdValidationError);
	});
});

describe("InviteToken", () => {
	const validToken = "a".repeat(32);

	it("creates an InviteToken from a 32-character string", () => {
		const token = asInviteToken(validToken);

		expect(token).toBe(validToken);
		expect(typeof token).toBe("string");
	});

	it("creates an InviteToken from a string longer than 32 characters", () => {
		const longToken = "a".repeat(64);
		const token = asInviteToken(longToken);

		expect(token).toBe(longToken);
	});

	it("throws IdValidationError for 31-character string (boundary case)", () => {
		const shortToken = "a".repeat(31);

		expect(() => asInviteToken(shortToken)).toThrow(IdValidationError);
		expect(() => asInviteToken(shortToken)).toThrow(
			"InviteToken must be at least 32 characters",
		);
	});

	it("throws IdValidationError for very short strings", () => {
		expect(() => asInviteToken("abc")).toThrow(IdValidationError);
		expect(() => asInviteToken("abc")).toThrow(
			"InviteToken must be at least 32 characters",
		);
	});

	it("throws for empty string", () => {
		expect(() => asInviteToken("")).toThrow(IdValidationError);
	});

	it("preserves string operations", () => {
		const token = asInviteToken(validToken);

		expect(token.length).toBe(32);
		expect(token.startsWith("a")).toBe(true);
	});

	describe("Type safety", () => {
		it("branded types are compatible with string at runtime", () => {
			const inviteId: InviteId = asInviteId("invite-id");
			const inviteToken: InviteToken = asInviteToken(validToken);

			const idAsString: string = inviteId;
			const tokenAsString: string = inviteToken;

			expect(idAsString).toBe("invite-id");
			expect(tokenAsString).toBe(validToken);
		});
	});
});
