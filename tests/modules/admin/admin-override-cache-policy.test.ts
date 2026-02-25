import { describe, expect, it } from "vitest";
import {
	type AdminOverrideState,
	adminOverrideCachePolicy,
} from "@/modules/admin/application/cache/admin-override-cache-policy";
import { normalizedEmailSchema } from "@/modules/kernel";
import { asChatId, asUserId } from "@/modules/kernel/domain/ids";

describe("adminOverrideCachePolicy", () => {
	describe("buildKey", () => {
		it("builds key with chatId", () => {
			const key = adminOverrideCachePolicy.buildKey({
				chatId: asChatId("chat-123"),
			});
			expect(key).toBe("admin:override:chat-123");
		});
	});

	describe("policy configuration", () => {
		it("has correct name", () => {
			expect(adminOverrideCachePolicy.name).toBe("admin-override");
		});

		it("has 1 hour TTL", () => {
			expect(adminOverrideCachePolicy.ttlSeconds).toBe(3600);
		});
	});

	describe("schema validation", () => {
		it("returns true for valid AdminOverrideState", () => {
			const validState: AdminOverrideState = {
				adminId: asUserId("admin-1"),
				adminEmail: normalizedEmailSchema.parse("admin@example.com"),
				chatId: asChatId("chat-123"),
				activatedAt: new Date("2024-01-01T00:00:00.000Z").getTime(),
			};
			expect(
				adminOverrideCachePolicy.schema.safeParse(validState).success,
			).toBe(true);
		});

		it("returns false for null", () => {
			expect(adminOverrideCachePolicy.schema.safeParse(null).success).toBe(
				false,
			);
		});

		it("returns false for undefined", () => {
			expect(adminOverrideCachePolicy.schema.safeParse(undefined).success).toBe(
				false,
			);
		});

		it("returns false for non-object", () => {
			expect(adminOverrideCachePolicy.schema.safeParse("string").success).toBe(
				false,
			);
			expect(adminOverrideCachePolicy.schema.safeParse(123).success).toBe(
				false,
			);
		});

		it("returns false when adminId is missing", () => {
			const invalid = {
				adminEmail: "admin@example.com",
				chatId: "chat-123",
				activatedAt: new Date("2024-01-01T00:00:00.000Z").getTime(),
			};
			expect(adminOverrideCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});

		it("returns false when adminEmail is missing", () => {
			const invalid = {
				adminId: "admin-1",
				chatId: "chat-123",
				activatedAt: new Date("2024-01-01T00:00:00.000Z").getTime(),
			};
			expect(adminOverrideCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});

		it("returns false when chatId is missing", () => {
			const invalid = {
				adminId: "admin-1",
				adminEmail: "admin@example.com",
				activatedAt: new Date("2024-01-01T00:00:00.000Z").getTime(),
			};
			expect(adminOverrideCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});

		it("returns false when activatedAt is missing", () => {
			const invalid = {
				adminId: "admin-1",
				adminEmail: "admin@example.com",
				chatId: "chat-123",
			};
			expect(adminOverrideCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});

		it("returns false when activatedAt is not a number", () => {
			const invalid = {
				adminId: "admin-1",
				adminEmail: "admin@example.com",
				chatId: "chat-123",
				activatedAt: "not-a-number",
			};
			expect(adminOverrideCachePolicy.schema.safeParse(invalid).success).toBe(
				false,
			);
		});
	});

	describe("shouldCache", () => {
		it("returns true for non-null values", () => {
			const state: AdminOverrideState = {
				adminId: asUserId("admin-1"),
				adminEmail: normalizedEmailSchema.parse("admin@example.com"),
				chatId: asChatId("chat-123"),
				activatedAt: new Date("2024-01-01T00:00:00.000Z").getTime(),
			};
			expect(adminOverrideCachePolicy.shouldCache?.(state)).toBe(true);
		});

		it("returns false for null", () => {
			expect(adminOverrideCachePolicy.shouldCache?.(null)).toBe(false);
		});
	});
});
