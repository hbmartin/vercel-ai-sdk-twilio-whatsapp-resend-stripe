import { describe, expect, it } from "vitest";
import {
	createUnconfiguredExternalUsersData,
	resolveExternalUsersListParams,
	toExternalUserIdentity,
} from "@/app/admin/actions/invites/list-external-users-helpers";
import { ADMIN_PAGE_SIZE } from "@/modules/admin/domain";

describe("list external users helpers", () => {
	it("builds a stable external user identity", () => {
		const identity = toExternalUserIdentity({
			externalSource: "attio",
			externalRef: "attio-123",
		});

		expect(identity).toBe("attio::attio-123");
	});

	it("uses default pagination values when absent", () => {
		expect(resolveExternalUsersListParams({})).toEqual({
			search: undefined,
			limit: ADMIN_PAGE_SIZE,
			offset: 0,
			statusId: undefined,
			statusAttributeSlug: undefined,
		});
	});

	it("preserves explicit list params", () => {
		expect(
			resolveExternalUsersListParams({
				search: "alice",
				limit: 25,
				offset: 10,
				statusId: "status-1",
				statusAttributeSlug: "invite_status",
			}),
		).toEqual({
			search: "alice",
			limit: 25,
			offset: 10,
			statusId: "status-1",
			statusAttributeSlug: "invite_status",
		});
	});

	it("returns unconfigured external users payload", () => {
		expect(createUnconfiguredExternalUsersData()).toEqual({
			users: [],
			invitedExternalRefs: [],
			hasMore: false,
			nextOffset: 0,
			total: 0,
			isExternalAuthorityConfigured: false,
		});
	});
});
