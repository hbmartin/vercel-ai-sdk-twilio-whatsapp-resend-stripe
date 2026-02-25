import { describe, expect, it } from "vitest";
import type { E164PhoneNumber, NormalizedEmail } from "@/modules/kernel/domain";
import { asUserId } from "@/modules/kernel/domain";
import type {
	ExternalIdentity,
	ExternalRef,
	ExternalServiceId,
} from "@/modules/users/domain";
import {
	DuplicateUserError,
	ExternalUserPasswordForbiddenError,
	UserNotFoundError,
} from "@/modules/users/domain";

describe("user domain errors", () => {
	it("creates UserNotFoundError with details", () => {
		const userId = asUserId("user-1");
		const error = new UserNotFoundError(userId);

		expect(error.name).toBe("UserNotFoundError");
		expect(error.code).toBe("users.not_found");
		expect(error.category).toBe("not_found");
		expect(error.message).toBe("User not found");
		expect(error.details).toEqual({ userId });
	});

	it("creates ExternalUserPasswordForbiddenError for set action", () => {
		const userId = asUserId("user-2");
		const error = new ExternalUserPasswordForbiddenError({
			userId,
			action: "set",
		});

		expect(error.name).toBe("ExternalUserPasswordForbiddenError");
		expect(error.code).toBe("users.external_password_forbidden");
		expect(error.category).toBe("forbidden");
		expect(error.message).toBe("Cannot set password for external users");
		expect(error.details).toEqual({ userId, action: "set" });
	});

	it("creates ExternalUserPasswordForbiddenError for reset action", () => {
		const userId = asUserId("user-3");
		const error = new ExternalUserPasswordForbiddenError({
			userId,
			action: "reset",
		});

		expect(error.message).toBe("Cannot reset password for external users");
		expect(error.details).toEqual({ userId, action: "reset" });
	});

	describe("DuplicateUserError", () => {
		it("creates error with email conflict", () => {
			const email = "test@example.com" as NormalizedEmail;
			const error = new DuplicateUserError({
				email,
				conflictField: "email",
			});

			expect(error.name).toBe("DuplicateUserError");
			expect(error.code).toBe("users.duplicate");
			expect(error.category).toBe("conflict");
			expect(error.email).toBe(email);
			expect(error.conflictField).toBe("email");
		});

		it("creates error with phone conflict", () => {
			const phone = "+15551234567" as E164PhoneNumber;
			const error = new DuplicateUserError({
				phone,
				conflictField: "phone",
			});

			expect(error.phone).toBe(phone);
			expect(error.conflictField).toBe("phone");
		});

		it("creates error with external identity conflict", () => {
			const externalIdentity: ExternalIdentity = {
				source: "google" as ExternalServiceId,
				ref: "google-user-123" as ExternalRef,
			};
			const error = new DuplicateUserError({
				externalIdentity,
				conflictField: "external_identity",
			});

			expect(error.externalIdentity).toEqual(externalIdentity);
			expect(error.conflictField).toBe("external_identity");
			expect(error.details).toEqual({
				email: undefined,
				phone: undefined,
				externalIdentity,
				conflictField: "external_identity",
			});
		});

		it("defaults to unknown conflict field when not specified", () => {
			const error = new DuplicateUserError({});

			expect(error.conflictField).toBe("unknown");
		});

		it("includes all conflict values in details", () => {
			const email = "test@example.com" as NormalizedEmail;
			const phone = "+15551234567" as E164PhoneNumber;
			const externalIdentity: ExternalIdentity = {
				source: "okta" as ExternalServiceId,
				ref: "okta-ref-456" as ExternalRef,
			};

			const error = new DuplicateUserError({
				email,
				phone,
				externalIdentity,
				conflictField: "external_identity",
			});

			expect(error.details).toEqual({
				email,
				phone,
				externalIdentity,
				conflictField: "external_identity",
			});
		});
	});
});
