import { describe, expect, it, vi } from "vitest";
import type { ExternalUserAuthority } from "@/modules/external-users";
import type { UserRepository } from "@/modules/users/application/ports/user-repository";
import type { ExternalUser, InternalUser } from "@/modules/users/domain";
import {
	dumpExternalUser,
	readAttioApiKeyFromEnvFile,
} from "@/scripts/dump-external-user";

function createUserRepositoryStub(
	overrides: Partial<UserRepository> = {},
): UserRepository {
	return {
		create: vi.fn(),
		getByEmail: vi.fn(),
		getByPhone: vi.fn(),
		getById: vi.fn(),
		getByExternalRef: vi.fn(),
		getUsersByExternalRefs: vi.fn(),
		getCredentialsByEmail: vi.fn(),
		getCredentialsById: vi.fn(),
		resetTotp: vi.fn(),
		setTotp: vi.fn(),
		consumeTotpWindow: vi.fn(),
		update: vi.fn(),
		updateStatusIfCurrent: vi.fn(),
		delete: vi.fn(),
		deleteByIdReturningUser: vi.fn(),
		countUsers: vi.fn(),
		listPaginated: vi.fn(),
		saveOnboardingProfile: vi.fn(),
		...overrides,
	};
}

function createAuthorityStub(
	overrides: Partial<ExternalUserAuthority> = {},
): ExternalUserAuthority {
	return {
		authorizeAndGetUser: vi.fn(),
		updateUser: vi.fn(),
		updateInviteStatus: vi.fn(),
		listUsers: vi.fn(),
		getFilterListOptions: vi.fn(),
		getEnrichedProfile: vi.fn(),
		...overrides,
	};
}

const EXTERNAL_USER: ExternalUser = {
	id: "user-123" as ExternalUser["id"],
	kind: "external",
	name: "Alice" as ExternalUser["name"],
	email: "alice@example.com" as ExternalUser["email"],
	phone: "+15551234567" as ExternalUser["phone"],
	status: "active" as ExternalUser["status"],
	externalSource: "attio" as ExternalUser["externalSource"],
	externalRef: "rec-abc" as ExternalUser["externalRef"],
	lastExternalVerificationAt: new Date("2025-06-01T00:00:00Z"),
	onboardingProfile: null,
	onboardingSummary: null,
};

const INTERNAL_USER: InternalUser = {
	id: "user-456" as InternalUser["id"],
	kind: "internal",
	name: "Bob" as InternalUser["name"],
	email: "bob@example.com" as InternalUser["email"],
	phone: "+15559876543" as InternalUser["phone"],
	status: "active" as InternalUser["status"],
	onboardingProfile: null,
	onboardingSummary: null,
};

describe("readAttioApiKeyFromEnvFile", () => {
	it("extracts unquoted API key", () => {
		const content = "ATTIO_API_KEY=sk_test_abc123";
		expect(readAttioApiKeyFromEnvFile(content)).toBe("sk_test_abc123");
	});

	it("extracts double-quoted API key", () => {
		const content = 'ATTIO_API_KEY="sk_test_quoted"';
		expect(readAttioApiKeyFromEnvFile(content)).toBe("sk_test_quoted");
	});

	it("extracts single-quoted API key", () => {
		const content = "ATTIO_API_KEY='sk_test_single'";
		expect(readAttioApiKeyFromEnvFile(content)).toBe("sk_test_single");
	});

	it("extracts key from multiline content", () => {
		const content = [
			"POSTGRES_URL=postgres://localhost/db",
			"ATTIO_API_KEY=sk_test_multi",
			"OTHER_VAR=value",
		].join("\n");
		expect(readAttioApiKeyFromEnvFile(content)).toBe("sk_test_multi");
	});

	it("returns null when key is missing", () => {
		const content = "OTHER_VAR=value";
		expect(readAttioApiKeyFromEnvFile(content)).toBeNull();
	});

	it("returns null for empty content", () => {
		expect(readAttioApiKeyFromEnvFile("")).toBeNull();
	});
});

describe("dumpExternalUser", () => {
	it("returns local user and attio data for external user", async () => {
		const authResult = {
			outcome: "authorized" as const,
			user: {
				name: EXTERNAL_USER.name,
				email: EXTERNAL_USER.email,
				phone: EXTERNAL_USER.phone,
				externalSource: EXTERNAL_USER.externalSource,
				externalRef: EXTERNAL_USER.externalRef,
			},
		};
		const enriched = { Company: "Acme", Title: "Engineer" };

		const userRepository = createUserRepositoryStub({
			getById: vi.fn().mockResolvedValue(EXTERNAL_USER),
		});
		const authority = createAuthorityStub({
			authorizeAndGetUser: vi.fn().mockResolvedValue(authResult),
			getEnrichedProfile: vi.fn().mockResolvedValue(enriched),
		});

		const result = await dumpExternalUser("user-123", {
			userRepository,
			authority,
		});

		expect(result.localUser).toEqual(EXTERNAL_USER);
		expect(result.authorization).toEqual(authResult);
		expect(result.enrichedProfile).toEqual(enriched);
		expect(authority.authorizeAndGetUser).toHaveBeenCalledWith({
			phone: EXTERNAL_USER.phone,
			externalRef: EXTERNAL_USER.externalRef,
		});
		expect(authority.getEnrichedProfile).toHaveBeenCalledWith({
			externalRef: EXTERNAL_USER.externalRef,
		});
	});

	it("skips attio calls for internal user", async () => {
		const userRepository = createUserRepositoryStub({
			getById: vi.fn().mockResolvedValue(INTERNAL_USER),
		});
		const authority = createAuthorityStub();

		const result = await dumpExternalUser("user-456", {
			userRepository,
			authority,
		});

		expect(result.localUser).toEqual(INTERNAL_USER);
		expect(result.authorization).toEqual({ outcome: "unauthorized" });
		expect(result.enrichedProfile).toBeNull();
		expect(authority.authorizeAndGetUser).not.toHaveBeenCalled();
	});

	it("throws when user is not found", async () => {
		const userRepository = createUserRepositoryStub({
			getById: vi.fn().mockResolvedValue(null),
		});
		const authority = createAuthorityStub();

		await expect(
			dumpExternalUser("nonexistent", { userRepository, authority }),
		).rejects.toThrow("User not found: nonexistent");
	});

	it("returns null enriched profile when authority lacks getEnrichedProfile", async () => {
		const authResult = {
			outcome: "authorized" as const,
			user: {
				name: EXTERNAL_USER.name,
				email: EXTERNAL_USER.email,
				phone: EXTERNAL_USER.phone,
				externalSource: EXTERNAL_USER.externalSource,
				externalRef: EXTERNAL_USER.externalRef,
			},
		};
		const userRepository = createUserRepositoryStub({
			getById: vi.fn().mockResolvedValue(EXTERNAL_USER),
		});
		const authority = createAuthorityStub({
			authorizeAndGetUser: vi.fn().mockResolvedValue(authResult),
			getEnrichedProfile: undefined,
		});

		const result = await dumpExternalUser("user-123", {
			userRepository,
			authority,
		});

		expect(result.enrichedProfile).toBeNull();
	});
});
