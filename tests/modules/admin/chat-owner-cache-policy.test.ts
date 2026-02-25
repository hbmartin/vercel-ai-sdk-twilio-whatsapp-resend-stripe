import { describe, expect, it } from "vitest";
import { chatOwnerCachePolicy } from "@/modules/admin/application/cache/chat-owner-cache-policy";
import type { NormalizedEmail } from "@/modules/kernel";
import { asChatId, asUserId } from "@/modules/kernel/domain/ids";
import { toE164PhoneNumber } from "@/modules/whatsapp";

describe("chatOwnerCachePolicy", () => {
	describe("buildKey", () => {
		it("builds key with chatId", () => {
			const key = chatOwnerCachePolicy.buildKey({
				chatId: asChatId("chat-123"),
			});
			expect(key).toBe("admin:chat-owner:chat-123");
		});
	});

	describe("policy configuration", () => {
		it("has correct name", () => {
			expect(chatOwnerCachePolicy.name).toBe("admin.chat_owner");
		});

		it("has 5 minute TTL", () => {
			expect(chatOwnerCachePolicy.ttlSeconds).toBe(300);
		});
	});

	describe("schema validation", () => {
		it("returns true for valid ChatOwnerData", () => {
			const valid = {
				id: asUserId("user-123"),
				name: "User Example",
				email: "user@example.com",
				phone: "+15555550123",
				kind: "internal",
				status: "active",
			};
			expect(chatOwnerCachePolicy.schema.safeParse(valid).success).toBe(true);
		});

		it("returns false for null", () => {
			expect(chatOwnerCachePolicy.schema.safeParse(null).success).toBe(false);
		});

		it("returns false for undefined", () => {
			expect(chatOwnerCachePolicy.schema.safeParse(undefined).success).toBe(
				false,
			);
		});

		it("returns false for non-object", () => {
			expect(chatOwnerCachePolicy.schema.safeParse("string").success).toBe(
				false,
			);
			expect(chatOwnerCachePolicy.schema.safeParse(123).success).toBe(false);
		});

		it("returns false when id is missing", () => {
			const invalid = {
				name: "User Example",
				email: "user@example.com",
				phone: "+15555550123",
				kind: "internal",
				status: "active",
			};
			expect(chatOwnerCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});

		it("returns false when email is missing", () => {
			const invalid = {
				id: "user-123",
				name: "User Example",
				phone: "+15555550123",
				kind: "internal",
				status: "active",
			};
			expect(chatOwnerCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});

		it("returns false when phone is missing", () => {
			const invalid = {
				id: "user-123",
				name: "User Example",
				email: "user@example.com",
				kind: "internal",
				status: "active",
			};
			expect(chatOwnerCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});

		it("returns false when name is missing", () => {
			const invalid = {
				id: "user-123",
				email: "user@example.com",
				phone: "+15555550123",
				kind: "internal",
				status: "active",
			};
			expect(chatOwnerCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});

		it("returns false when kind is missing", () => {
			const invalid = {
				id: "user-123",
				name: "User Example",
				email: "user@example.com",
				phone: "+15555550123",
				status: "active",
			};
			expect(chatOwnerCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});

		it("returns false when status is missing", () => {
			const invalid = {
				id: "user-123",
				name: "User Example",
				email: "user@example.com",
				phone: "+15555550123",
				kind: "internal",
			};
			expect(chatOwnerCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});

		it("returns false when id is not a string", () => {
			const invalid = {
				id: 123,
				name: "User Example",
				email: "user@example.com",
				phone: "+15555550123",
				kind: "internal",
				status: "active",
			};
			expect(chatOwnerCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});

		it("returns false when email is not a string", () => {
			const invalid = {
				id: "user-123",
				name: "User Example",
				email: 123,
				phone: "+15555550123",
				kind: "internal",
				status: "active",
			};
			expect(chatOwnerCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});

		it("returns false when phone is not a string", () => {
			const invalid = {
				id: "user-123",
				name: "User Example",
				email: "user@example.com",
				phone: 123,
				kind: "internal",
				status: "active",
			};
			expect(chatOwnerCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});

		it("returns false when name is not a string", () => {
			const invalid = {
				id: "user-123",
				name: 123,
				email: "user@example.com",
				phone: "+15555550123",
				kind: "internal",
				status: "active",
			};
			expect(chatOwnerCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});

		it("returns false when kind is not a string", () => {
			const invalid = {
				id: "user-123",
				name: "User Example",
				email: "user@example.com",
				phone: "+15555550123",
				kind: 123,
				status: "active",
			};
			expect(chatOwnerCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});

		it("returns false when status is not a string", () => {
			const invalid = {
				id: "user-123",
				name: "User Example",
				email: "user@example.com",
				phone: "+15555550123",
				kind: "internal",
				status: 123,
			};
			expect(chatOwnerCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});
	});

	describe("shouldCache", () => {
		it("returns true for non-null values", () => {
			const chatOwnerData = {
				id: asUserId("user-123"),
				name: "User Example",
				email: "user@example.com" as NormalizedEmail,
				phone: toE164PhoneNumber("+15555550123"),
				kind: "internal",
				status: "active",
			};
			expect(chatOwnerCachePolicy.shouldCache?.(chatOwnerData)).toBe(true);
		});

		it("returns false for null", () => {
			expect(chatOwnerCachePolicy.shouldCache?.(null)).toBe(false);
		});
	});
});
