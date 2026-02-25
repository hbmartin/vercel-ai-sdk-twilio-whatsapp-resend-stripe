import { describe, expect, it } from "vitest";
import { createUnconfiguredExternalUserAuthority } from "@/modules/external-users/infrastructure/unconfigured-external-user-authority";
import { asExternalRef } from "@/modules/users/domain/external-service";

describe("createUnconfiguredExternalUserAuthority", () => {
	it("no-ops invite status updates", async () => {
		const authority = createUnconfiguredExternalUserAuthority();

		await expect(
			authority.updateInviteStatus({
				externalRef: asExternalRef("external-1"),
			}),
		).resolves.toBeUndefined();
	});
});
