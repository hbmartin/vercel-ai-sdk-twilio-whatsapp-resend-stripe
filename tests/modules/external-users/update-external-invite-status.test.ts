import { describe, expect, it, vi } from "vitest";
import type { ExternalUserAuthority } from "@/modules/external-users";
import { createUpdateExternalInviteStatus } from "@/modules/external-users";
import type { Logger } from "@/modules/kernel/observability";
import {
	asExternalRef,
	externalServiceIdSchema,
} from "@/modules/users/domain/external-service";

const buildAuthority = (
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

describe("updateExternalInviteStatus", () => {
	it("returns synced when authority update succeeds", async () => {
		const authority = buildAuthority();
		const logger = buildLogger();
		const updateExternalInviteStatus = createUpdateExternalInviteStatus({
			externalUserAuthority: authority,
			logger,
		});

		const result = await updateExternalInviteStatus({
			externalRef: asExternalRef("external-1"),
			externalSource: externalServiceIdSchema.parse("attio"),
		});

		expect(result).toEqual({ outcome: "synced" });
		expect(authority.updateInviteStatus).toHaveBeenCalledWith({
			externalRef: asExternalRef("external-1"),
		});
	});

	it("returns skipped when externalRef is missing", async () => {
		const authority = buildAuthority();
		const logger = buildLogger();
		const updateExternalInviteStatus = createUpdateExternalInviteStatus({
			externalUserAuthority: authority,
			logger,
		});

		const result = await updateExternalInviteStatus({});

		expect(result).toEqual({
			outcome: "skipped",
			reason: "missing_external_ref",
		});
		expect(authority.updateInviteStatus).not.toHaveBeenCalled();
	});

	it("returns failed when authority throws", async () => {
		const authority = buildAuthority({
			updateInviteStatus: vi
				.fn()
				.mockRejectedValue(new Error("attio update failed")),
		});
		const logger = buildLogger();
		const updateExternalInviteStatus = createUpdateExternalInviteStatus({
			externalUserAuthority: authority,
			logger,
		});
		const externalRef = asExternalRef("external-1");
		const externalSource = externalServiceIdSchema.parse("attio");

		const result = await updateExternalInviteStatus({
			externalRef,
			externalSource,
		});

		expect(result).toEqual({
			outcome: "failed",
			error: "attio update failed",
		});
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "external_users.update_invite_status_failed",
				error: "attio update failed",
				details: {
					externalRef,
					externalSource,
				},
			}),
		);
	});

	it("stringifies non-Error thrown values", async () => {
		const authority = buildAuthority({
			updateInviteStatus: vi.fn().mockRejectedValue("string error"),
		});
		const logger = buildLogger();
		const updateExternalInviteStatus = createUpdateExternalInviteStatus({
			externalUserAuthority: authority,
			logger,
		});

		const result = await updateExternalInviteStatus({
			externalRef: asExternalRef("external-1"),
		});

		expect(result).toEqual({
			outcome: "failed",
			error: "string error",
		});
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				error: "string error",
				exception: undefined,
			}),
		);
	});

	it("syncs with externalRef only and no externalSource", async () => {
		const authority = buildAuthority();
		const logger = buildLogger();
		const updateExternalInviteStatus = createUpdateExternalInviteStatus({
			externalUserAuthority: authority,
			logger,
		});

		const result = await updateExternalInviteStatus({
			externalRef: asExternalRef("external-1"),
		});

		expect(result).toEqual({ outcome: "synced" });
		expect(authority.updateInviteStatus).toHaveBeenCalledWith({
			externalRef: asExternalRef("external-1"),
		});
	});

	it("logs externalSource as undefined in error details when not provided", async () => {
		const authority = buildAuthority({
			updateInviteStatus: vi.fn().mockRejectedValue(new Error("update failed")),
		});
		const logger = buildLogger();
		const updateExternalInviteStatus = createUpdateExternalInviteStatus({
			externalUserAuthority: authority,
			logger,
		});

		await updateExternalInviteStatus({
			externalRef: asExternalRef("external-1"),
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				details: {
					externalRef: asExternalRef("external-1"),
					externalSource: undefined,
				},
			}),
		);
	});

	it("skips when externalRef is undefined", async () => {
		const authority = buildAuthority();
		const logger = buildLogger();
		const updateExternalInviteStatus = createUpdateExternalInviteStatus({
			externalUserAuthority: authority,
			logger,
		});

		const result = await updateExternalInviteStatus({
			externalSource: externalServiceIdSchema.parse("attio"),
		});

		expect(result).toEqual({
			outcome: "skipped",
			reason: "missing_external_ref",
		});
		expect(authority.updateInviteStatus).not.toHaveBeenCalled();
	});

	it("creates default logger when none provided", async () => {
		const authority = buildAuthority({
			updateInviteStatus: vi
				.fn()
				.mockRejectedValue(new Error("should not surface")),
		});
		const updateExternalInviteStatus = createUpdateExternalInviteStatus({
			externalUserAuthority: authority,
		});

		const result = await updateExternalInviteStatus({
			externalRef: asExternalRef("external-1"),
		});

		expect(result.outcome).toBe("failed");
	});
});
