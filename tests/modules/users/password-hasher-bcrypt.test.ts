import { describe, expect, it } from "vitest";
import { createPasswordHasher } from "@/modules/users/infrastructure/password-hasher-bcrypt";

describe("createPasswordHasher", () => {
	it("hashes a password", async () => {
		const hasher = createPasswordHasher();

		const hashed = await hasher.hash("testpassword123");

		expect(hashed).not.toBe("testpassword123");
		expect(hashed.length).toBeGreaterThan(0);
	});

	it("produces different hashes for same password", async () => {
		const hasher = createPasswordHasher();
		const password = "samepassword";

		const hash1 = await hasher.hash(password);
		const hash2 = await hasher.hash(password);

		expect(hash1).not.toBe(hash2);
	});

	it("compares password with hash correctly", async () => {
		const hasher = createPasswordHasher();
		const password = "mySecurePassword123";

		const hashed = await hasher.hash(password);
		const isMatch = await hasher.compare(password, hashed);

		expect(isMatch).toBe(true);
	});

	it("returns false for incorrect password", async () => {
		const hasher = createPasswordHasher();
		const correctPassword = "correctPassword";
		const wrongPassword = "wrongPassword";

		const hashed = await hasher.hash(correctPassword);
		const isMatch = await hasher.compare(wrongPassword, hashed);

		expect(isMatch).toBe(false);
	});

	it("uses custom salt rounds when provided", async () => {
		const hasher = createPasswordHasher({ saltRounds: 4 });
		const password = "testPassword";

		const hashed = await hasher.hash(password);
		const isMatch = await hasher.compare(password, hashed);

		expect(isMatch).toBe(true);
	});

	it("uses default salt rounds when not provided", async () => {
		const hasher = createPasswordHasher({});
		const password = "testPassword";

		const hashed = await hasher.hash(password);
		const isMatch = await hasher.compare(password, hashed);

		expect(isMatch).toBe(true);
	});
});
