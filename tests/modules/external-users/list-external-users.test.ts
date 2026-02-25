import { describe, expect, it, vi } from "vitest";
import type { ExternalUserAuthority } from "@/modules/external-users";
import { createListExternalUsers } from "@/modules/external-users";
import { normalizedEmailSchema } from "@/modules/kernel";
import { toE164PhoneNumber, toUserName } from "@/modules/kernel/domain";
import {
	asExternalRef,
	externalServiceIdSchema,
} from "@/modules/users/domain/external-service";

function buildAuthority(
	overrides: Partial<ExternalUserAuthority> = {},
): ExternalUserAuthority {
	return {
		authorizeAndGetUser: vi.fn().mockResolvedValue({ outcome: "unauthorized" }),
		updateUser: vi.fn().mockResolvedValue(undefined),
		updateInviteStatus: vi.fn().mockResolvedValue(undefined),
		listUsers: vi.fn().mockResolvedValue({
			items: [],
			hasMore: false,
			nextOffset: 0,
			total: 0,
		}),
		getFilterListOptions: vi.fn().mockResolvedValue(undefined),
		...overrides,
	};
}

describe("listExternalUsers", () => {
	it("uses default offset and limit when omitted", async () => {
		const authority = buildAuthority();
		const listExternalUsers = createListExternalUsers({
			externalUserAuthority: authority,
		});

		await listExternalUsers({});

		expect(authority.listUsers).toHaveBeenCalledWith({
			offset: 0,
			limit: 20,
		});
	});

	it("forwards search, offset, and limit to authority", async () => {
		const authority = buildAuthority();
		const listExternalUsers = createListExternalUsers({
			externalUserAuthority: authority,
		});

		await listExternalUsers({
			search: "alice",
			offset: 40,
			limit: 10,
		});

		expect(authority.listUsers).toHaveBeenCalledWith({
			search: "alice",
			offset: 40,
			limit: 10,
		});
	});

	it("trims search and omits it when blank", async () => {
		const authority = buildAuthority();
		const listExternalUsers = createListExternalUsers({
			externalUserAuthority: authority,
		});

		await listExternalUsers({ search: "   " });

		expect(authority.listUsers).toHaveBeenCalledWith({
			offset: 0,
			limit: 20,
		});
	});

	it("passes status filter only when both status params are provided", async () => {
		const authority = buildAuthority();
		const listExternalUsers = createListExternalUsers({
			externalUserAuthority: authority,
		});

		await listExternalUsers({
			statusId: "status-1",
			statusAttributeSlug: "target",
		});

		expect(authority.listUsers).toHaveBeenCalledWith({
			offset: 0,
			limit: 20,
			statusId: "status-1",
			statusAttributeSlug: "target",
		});
	});

	it("does not pass partial status filter params", async () => {
		const authority = buildAuthority();
		const listExternalUsers = createListExternalUsers({
			externalUserAuthority: authority,
		});

		await listExternalUsers({ statusId: "status-1" });

		expect(authority.listUsers).toHaveBeenCalledWith({
			offset: 0,
			limit: 20,
		});
	});

	it("maps authority response to use case response", async () => {
		const user = {
			name: toUserName("Alice Smith"),
			email: normalizedEmailSchema.parse("alice@example.com"),
			phone: toE164PhoneNumber("+15555550101"),
			externalSource: externalServiceIdSchema.parse("attio"),
			externalRef: asExternalRef("attio-1"),
		};
		const authority = buildAuthority({
			listUsers: vi.fn().mockResolvedValue({
				items: [user],
				hasMore: true,
				nextOffset: 20,
			}),
		});
		const listExternalUsers = createListExternalUsers({
			externalUserAuthority: authority,
		});

		const result = await listExternalUsers({ search: "alice" });

		expect(result).toEqual({
			users: [user],
			hasMore: true,
			nextOffset: 20,
		});
	});

	it("propagates authority errors", async () => {
		const authority = buildAuthority({
			listUsers: vi.fn().mockRejectedValue(new Error("Authority unavailable")),
		});
		const listExternalUsers = createListExternalUsers({
			externalUserAuthority: authority,
		});

		await expect(listExternalUsers({})).rejects.toThrow(
			"Authority unavailable",
		);
	});
});
