import { describe, expect, it } from "vitest";
import { ExternalUserIdentityMismatchError } from "@/modules/external-users/domain";

describe("external users domain errors", () => {
	it("creates ExternalUserIdentityMismatchError with details", () => {
		const error = new ExternalUserIdentityMismatchError({
			userId: "user-1",
			expectedRef: "expected-ref",
			actualRef: "actual-ref",
			expectedSource: "expected-source",
			actualSource: "actual-source",
		});

		expect(error.name).toBe("ExternalUserIdentityMismatchError");
		expect(error.code).toBe("external_users.identity_mismatch");
		expect(error.category).toBe("conflict");
		expect(error.message).toBe(
			"External user identity mismatch during verification",
		);
		expect(error.details).toEqual({
			userId: "user-1",
			expectedRef: "expected-ref",
			actualRef: "actual-ref",
			expectedSource: "expected-source",
			actualSource: "actual-source",
		});
	});
});
