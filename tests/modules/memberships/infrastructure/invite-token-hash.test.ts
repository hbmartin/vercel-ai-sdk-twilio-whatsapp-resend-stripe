import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { asInviteToken } from "@/modules/memberships/domain/ids";

describe("invite token hashing", () => {
	it("hashes tokens with sha256 hex", async () => {
		vi.resetModules();

		const { hashInviteToken } = await import(
			"@/modules/memberships/infrastructure/invite-token-hash"
		);
		const token = asInviteToken("a".repeat(48));
		const expected = createHash("sha256").update(token).digest("hex");

		expect(hashInviteToken(token)).toBe(expected);
	});

	it("produces different hashes for different tokens", async () => {
		vi.resetModules();

		const { hashInviteToken } = await import(
			"@/modules/memberships/infrastructure/invite-token-hash"
		);
		const tokenA = asInviteToken("a".repeat(48));
		const tokenB = asInviteToken("b".repeat(48));

		expect(hashInviteToken(tokenA)).not.toBe(hashInviteToken(tokenB));
	});
});
