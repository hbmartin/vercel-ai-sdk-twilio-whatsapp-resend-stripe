import { describe, expect, it } from "vitest";
import {
	isAlreadyMigrated,
	needsMigration,
} from "@/modules/whatsapp/domain/media-migration";

describe("media-migration", () => {
	describe("isAlreadyMigrated", () => {
		it("returns true for URL on exact blob.vercel-storage.com host", () => {
			expect(
				isAlreadyMigrated("https://blob.vercel-storage.com/image.jpg"),
			).toBe(true);
		});

		it("returns true for URL on subdomain of blob.vercel-storage.com", () => {
			expect(
				isAlreadyMigrated(
					"https://abc123.public.blob.vercel-storage.com/image.jpg",
				),
			).toBe(true);
		});

		it("returns true for deeply nested subdomain", () => {
			expect(
				isAlreadyMigrated(
					"https://foo.bar.baz.blob.vercel-storage.com/path/to/file.png",
				),
			).toBe(true);
		});

		it("returns true regardless of URL case", () => {
			expect(
				isAlreadyMigrated(
					"https://ABC123.PUBLIC.BLOB.VERCEL-STORAGE.COM/image.jpg",
				),
			).toBe(true);
		});

		it("returns false for Twilio media URL", () => {
			expect(
				isAlreadyMigrated(
					"https://api.twilio.com/2010-04-01/Accounts/AC123/Messages/MM456/Media/ME789",
				),
			).toBe(false);
		});

		it("returns false for other storage providers", () => {
			expect(
				isAlreadyMigrated("https://s3.amazonaws.com/bucket/file.jpg"),
			).toBe(false);
		});

		it("returns false for URL that contains but does not end with blob.vercel-storage.com", () => {
			expect(
				isAlreadyMigrated("https://blob.vercel-storage.com.evil.com/file.jpg"),
			).toBe(false);
		});

		it("returns false for invalid URL", () => {
			expect(isAlreadyMigrated("not-a-valid-url")).toBe(false);
		});

		it("returns false for empty string", () => {
			expect(isAlreadyMigrated("")).toBe(false);
		});

		it("returns false for URL with only protocol", () => {
			expect(isAlreadyMigrated("https://")).toBe(false);
		});
	});

	describe("needsMigration", () => {
		it("returns false for empty attachments array", () => {
			expect(needsMigration([])).toBe(false);
		});

		it("returns false when all attachments are already migrated", () => {
			const attachments = [
				{
					name: "image1.jpg",
					url: "https://abc.blob.vercel-storage.com/image1.jpg",
					contentType: "image/jpeg",
				},
				{
					name: "image2.png",
					url: "https://xyz.blob.vercel-storage.com/image2.png",
					contentType: "image/png",
				},
			];
			expect(needsMigration(attachments)).toBe(false);
		});

		it("returns true when some attachments need migration", () => {
			const attachments = [
				{
					name: "migrated.jpg",
					url: "https://abc.blob.vercel-storage.com/migrated.jpg",
					contentType: "image/jpeg",
				},
				{
					name: "not-migrated.jpg",
					url: "https://api.twilio.com/media/ME123",
					contentType: "image/jpeg",
				},
			];
			expect(needsMigration(attachments)).toBe(true);
		});

		it("returns true when all attachments need migration", () => {
			const attachments = [
				{
					name: "image1.jpg",
					url: "https://api.twilio.com/media/ME123",
					contentType: "image/jpeg",
				},
				{
					name: "image2.jpg",
					url: "https://api.twilio.com/media/ME456",
					contentType: "image/jpeg",
				},
			];
			expect(needsMigration(attachments)).toBe(true);
		});

		it("returns true for single attachment needing migration", () => {
			const attachments = [
				{
					name: "image.jpg",
					url: "https://api.twilio.com/media/ME123",
					contentType: "image/jpeg",
				},
			];
			expect(needsMigration(attachments)).toBe(true);
		});

		it("returns false for single already migrated attachment", () => {
			const attachments = [
				{
					name: "image.jpg",
					url: "https://abc.blob.vercel-storage.com/image.jpg",
					contentType: "image/jpeg",
				},
			];
			expect(needsMigration(attachments)).toBe(false);
		});
	});
});
