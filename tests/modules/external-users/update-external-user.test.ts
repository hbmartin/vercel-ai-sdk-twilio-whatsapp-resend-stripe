import { describe, expect, it, vi } from "vitest";
import type {
	ExternalUserAuthority,
	ExternalUserAuthorityUser,
} from "@/modules/external-users";
import { createUpdateExternalUser } from "@/modules/external-users";
import { normalizedEmailSchema } from "@/modules/kernel";
import { toE164PhoneNumber } from "@/modules/kernel/domain/phone";
import type { Logger } from "@/modules/kernel/observability";
import type { ExternalRef } from "@/modules/users";
import { externalServiceIdSchema } from "@/modules/users";

const buildExternalAuthority = (
	overrides: Partial<ExternalUserAuthority> = {},
): ExternalUserAuthority => ({
	authorizeAndGetUser: vi.fn().mockResolvedValue({ outcome: "unauthorized" }),
	updateUser: vi.fn().mockResolvedValue(undefined),
	updateInviteStatus: vi.fn().mockResolvedValue(undefined),
	listUsers: vi
		.fn()
		.mockResolvedValue({ items: [], hasMore: false, nextOffset: 0, total: 0 }),
	getFilterListOptions: vi.fn().mockResolvedValue(undefined),
	...overrides,
});

const buildLogger = (): Logger => ({
	debug: vi.fn(),
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
});

const buildAuthorityUser = (): ExternalUserAuthorityUser => ({
	name: "External User",
	email: normalizedEmailSchema.parse("external@example.com"),
	phone: toE164PhoneNumber("+15555550123"),
	externalSource: externalServiceIdSchema.parse("partner-service"),
	externalRef: "external-1" as ExternalRef,
});

describe("updateExternalUser", () => {
	it("returns synced outcome when authority updates successfully", async () => {
		const externalUserAuthority = buildExternalAuthority();
		const logger = buildLogger();
		const updateExternalUser = createUpdateExternalUser({
			externalUserAuthority,
			logger,
		});
		const params = buildAuthorityUser();

		const result = await updateExternalUser(params);

		expect(result).toEqual({ outcome: "synced" });
		expect(externalUserAuthority.updateUser).toHaveBeenCalledWith(params);
		expect(logger.error).not.toHaveBeenCalled();
	});

	it("returns failed outcome with error when authority update throws", async () => {
		const updateUser = vi.fn().mockRejectedValue("sync-failed");
		const externalUserAuthority = buildExternalAuthority({ updateUser });
		const logger = buildLogger();
		const updateExternalUser = createUpdateExternalUser({
			externalUserAuthority,
			logger,
		});
		const params = buildAuthorityUser();

		const result = await updateExternalUser(params);

		expect(result).toEqual({ outcome: "failed", error: "sync-failed" });
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "external_users.update_failed",
				error: "sync-failed",
				details: {
					externalRef: params.externalRef,
					externalSource: params.externalSource,
				},
			}),
		);
	});
});
