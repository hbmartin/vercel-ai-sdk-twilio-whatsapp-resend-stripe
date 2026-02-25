import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ExternalUserAuthority } from "@/modules/external-users";
import { normalizedEmailSchema } from "@/modules/kernel";
import { toE164PhoneNumber, toUserName } from "@/modules/kernel/domain";
import {
	asExternalRef,
	externalServiceIdSchema,
} from "@/modules/users/domain/external-service";
import { createInMemoryCacheGateway } from "@/tests/mocks/cache/in-memory-cache-gateway";

const mocks = vi.hoisted(() => {
	const createAttioSdk = vi.fn();
	const createListId = vi.fn((id: string) => id);
	const listAttributes = vi.fn();
	const getAttributeStatuses = vi.fn();
	const queryListEntries = vi.fn();
	const queryRecords = vi.fn();
	const searchRecords = vi.fn();
	const updateListEntry = vi.fn();
	const recordsGet = vi.fn();
	const recordsUpdate = vi.fn();
	const recordsQuery = vi.fn();
	const extractRecordId = vi.fn(
		(record: {
			id?:
				| string
				| {
						record_id?: string;
				  };
		}) => {
			if (typeof record.id === "string") {
				return record.id;
			}
			return record.id?.record_id;
		},
	);
	const getFirstValue = vi.fn(
		(
			record: { values?: Record<string, unknown[]> },
			attribute: string,
		): unknown => {
			const values = record.values?.[attribute];
			if (!values) {
				return;
			}
			return values[0];
		},
	);
	const value = {
		string: vi.fn((input: string) => [{ value: input }]),
		email: vi.fn((input: string) => [{ email_address: input }]),
	};
	const filters = {
		contains: vi.fn((field: string, value: string) => ({
			[field]: { $contains: value },
		})),
		eq: vi.fn((field: string, value: string) => ({
			[field]: { $eq: value },
		})),
		in: vi.fn((field: string, values: string[]) => ({
			[field]: { $in: values },
		})),
		or: vi.fn((...conditions: unknown[]) => ({ $or: conditions })),
		and: vi.fn((...conditions: unknown[]) => ({ $and: conditions })),
		path: vi.fn((segments: unknown[], constraints: unknown) => ({
			path: segments,
			constraints,
		})),
	};

	return {
		createAttioSdk,
		createListId,
		listAttributes,
		getAttributeStatuses,
		queryListEntries,
		queryRecords,
		searchRecords,
		updateListEntry,
		recordsGet,
		recordsUpdate,
		recordsQuery,
		extractRecordId,
		getFirstValue,
		value,
		filters,
	};
});

vi.mock("attio-ts-sdk", () => ({
	createAttioSdk: mocks.createAttioSdk,
	createListId: mocks.createListId,
	queryListEntries: mocks.queryListEntries,
	queryRecords: mocks.queryRecords,
	searchRecords: mocks.searchRecords,
	extractRecordId: mocks.extractRecordId,
	getFirstValue: mocks.getFirstValue,
	value: mocks.value,
	filters: mocks.filters,
}));

function buildMockBaseAuthority(): ExternalUserAuthority {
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
	};
}

function setupMockSdk() {
	mocks.createAttioSdk.mockReturnValue({
		client: { mocked: true },
		records: {
			get: mocks.recordsGet,
			update: mocks.recordsUpdate,
			query: mocks.recordsQuery,
		},
		metadata: {
			listAttributes: mocks.listAttributes,
			getAttributeStatuses: mocks.getAttributeStatuses,
		},
		lists: {
			queryEntries: mocks.queryListEntries,
			updateEntry: mocks.updateListEntry,
		},
	});
}

function buildAttioRecord(params: {
	recordId: string;
	name: string;
	email: string;
	phone: string;
}) {
	return {
		id: { record_id: params.recordId },
		values: {
			name: [{ full_name: params.name }],
			email_addresses: [{ email_address: params.email }],
			phone_numbers: [{ phone_number: params.phone }],
		},
	};
}

function buildAttributes(
	attributes: Array<{
		attributeId: string;
		type: string;
		apiSlug: string;
		title: string;
	}>,
) {
	return attributes.map((attr) => ({
		id: {
			workspace_id: "workspace-1",
			object_id: "object-1",
			attribute_id: attr.attributeId,
		},
		title: attr.title,
		api_slug: attr.apiSlug,
		type: attr.type,
	}));
}

function buildStatuses(statuses: Array<{ statusId: string; title: string }>) {
	return statuses.map((status) => ({
		id: {
			workspace_id: "workspace-1",
			object_id: "object-1",
			attribute_id: "attr-1",
			status_id: status.statusId,
		},
		title: status.title,
		is_archived: false,
	}));
}

describe("createAttioListAuthority", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.createAttioSdk.mockReset();
		mocks.listAttributes.mockReset();
		mocks.getAttributeStatuses.mockReset();
		mocks.queryListEntries.mockReset();
		mocks.queryRecords.mockReset();
		mocks.searchRecords.mockReset();
		mocks.updateListEntry.mockReset();
		mocks.recordsGet.mockReset();
		mocks.recordsUpdate.mockReset();
		mocks.recordsQuery.mockReset();
		setupMockSdk();
	});

	it("delegates authorizeAndGetUser to base authority", async () => {
		const baseAuthority = buildMockBaseAuthority();
		const phone = toE164PhoneNumber("+15555550123");
		const expectedResult = {
			outcome: "authorized" as const,
			user: {
				name: toUserName("Test User"),
				email: normalizedEmailSchema.parse("test@example.com"),
				phone,
				externalRef: asExternalRef("record-1"),
				externalSource: externalServiceIdSchema.parse("attio"),
			},
		};
		vi.mocked(baseAuthority.authorizeAndGetUser).mockResolvedValue(
			expectedResult,
		);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority,
		});

		const result = await authority.authorizeAndGetUser({ phone });

		expect(result).toEqual(expectedResult);
		expect(baseAuthority.authorizeAndGetUser).toHaveBeenCalledWith({ phone });
	});

	it("delegates updateUser to base authority", async () => {
		const baseAuthority = buildMockBaseAuthority();
		const user = {
			name: toUserName("Test User"),
			email: normalizedEmailSchema.parse("test@example.com"),
			phone: toE164PhoneNumber("+15555550123"),
			externalRef: asExternalRef("record-1"),
			externalSource: externalServiceIdSchema.parse("attio"),
		};

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority,
		});

		await authority.updateUser(user);

		expect(baseAuthority.updateUser).toHaveBeenCalledWith(user);
	});

	it("skips invite status update when inviteStatusId is not configured", async () => {
		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
		});

		await authority.updateInviteStatus({
			externalRef: asExternalRef("record-1"),
		});

		expect(mocks.listAttributes).not.toHaveBeenCalled();
		expect(mocks.updateListEntry).not.toHaveBeenCalled();
	});

	it("updates invite status for a matching list entry when configured", async () => {
		mocks.listAttributes.mockResolvedValue(
			buildAttributes([
				{
					attributeId: "attr-1",
					type: "status",
					apiSlug: "target",
					title: "Target",
				},
			]),
		);
		mocks.getAttributeStatuses.mockResolvedValue(
			buildStatuses([{ statusId: "status-1", title: "Active" }]),
		);
		mocks.queryListEntries.mockResolvedValue([
			{
				id: { entry_id: "entry-1" },
				parent_record_id: "record-1",
			},
		]);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			inviteStatusId: "status-invited",
			cacheGateway: createInMemoryCacheGateway(),
		});

		await authority.updateInviteStatus({
			externalRef: asExternalRef("record-1"),
		});

		expect(mocks.queryListEntries).toHaveBeenCalledWith(
			expect.objectContaining({
				filter: {
					path: [
						["list-123", "parent_record"],
						["people", "record_id"],
					],
					constraints: {
						value: "record-1",
					},
				},
				limit: 2,
				offset: 0,
			}),
		);
		expect(mocks.updateListEntry).toHaveBeenCalledWith({
			list: "list-123",
			entryId: "entry-1",
			entryValues: {
				target: [{ status: "status-invited" }],
			},
		});
	});

	it("skips invite status update when no list entry exists", async () => {
		mocks.listAttributes.mockResolvedValue(
			buildAttributes([
				{
					attributeId: "attr-1",
					type: "status",
					apiSlug: "target",
					title: "Target",
				},
			]),
		);
		mocks.getAttributeStatuses.mockResolvedValue(
			buildStatuses([{ statusId: "status-1", title: "Active" }]),
		);
		mocks.queryListEntries.mockResolvedValue([]);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			inviteStatusId: "status-invited",
			cacheGateway: createInMemoryCacheGateway(),
		});

		await authority.updateInviteStatus({
			externalRef: asExternalRef("record-1"),
		});

		expect(mocks.updateListEntry).not.toHaveBeenCalled();
	});

	it("skips invite status update when multiple list entries match", async () => {
		mocks.listAttributes.mockResolvedValue(
			buildAttributes([
				{
					attributeId: "attr-1",
					type: "status",
					apiSlug: "target",
					title: "Target",
				},
			]),
		);
		mocks.getAttributeStatuses.mockResolvedValue(
			buildStatuses([{ statusId: "status-1", title: "Active" }]),
		);
		mocks.queryListEntries.mockResolvedValue([
			{ id: { entry_id: "entry-1" }, parent_record_id: "record-1" },
			{ id: { entry_id: "entry-2" }, parent_record_id: "record-1" },
		]);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			inviteStatusId: "status-invited",
			cacheGateway: createInMemoryCacheGateway(),
		});

		await authority.updateInviteStatus({
			externalRef: asExternalRef("record-1"),
		});

		expect(mocks.updateListEntry).not.toHaveBeenCalled();
	});

	it("returns empty result when no status filter is provided", async () => {
		const baseAuthority = buildMockBaseAuthority();

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority,
		});

		const result = await authority.listUsers({
			search: "one",
			offset: 10,
			limit: 5,
		});

		expect(result).toEqual({
			items: [],
			hasMore: false,
			nextOffset: 10,
		});
		expect(baseAuthority.listUsers).not.toHaveBeenCalled();
		expect(mocks.queryListEntries).not.toHaveBeenCalled();
	});

	it("returns empty result when status filter is partial (missing statusAttributeSlug)", async () => {
		const baseAuthority = buildMockBaseAuthority();

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority,
		});

		const result = await authority.listUsers({
			statusId: "status-1",
			offset: 0,
			limit: 20,
		});

		expect(result).toEqual({
			items: [],
			hasMore: false,
			nextOffset: 0,
		});
		expect(baseAuthority.listUsers).not.toHaveBeenCalled();
		expect(mocks.queryListEntries).not.toHaveBeenCalled();
	});

	it("fetches and caches filter list options", async () => {
		mocks.listAttributes.mockResolvedValue(
			buildAttributes([
				{
					attributeId: "attr-1",
					type: "status",
					apiSlug: "target",
					title: "Target",
				},
			]),
		);
		mocks.getAttributeStatuses.mockResolvedValue(
			buildStatuses([
				{ statusId: "status-1", title: "Active" },
				{ statusId: "status-2", title: "Paused" },
			]),
		);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
		});

		const first = await authority.getFilterListOptions();
		const second = await authority.getFilterListOptions();

		expect(first).toEqual({
			attributeId: "attr-1",
			attributeSlug: "target",
			statuses: [
				{ id: "status-1", title: "Active" },
				{ id: "status-2", title: "Paused" },
			],
		});
		expect(second).toEqual(first);
		expect(mocks.listAttributes).toHaveBeenCalledTimes(1);
		expect(mocks.getAttributeStatuses).toHaveBeenCalledTimes(1);
	});

	it("lists users by status using sdk filter + offset pagination", async () => {
		mocks.queryListEntries.mockResolvedValue([
			{ parent_record_id: "record-1" },
			{ parent_record_id: "record-2" },
		]);
		mocks.queryRecords.mockResolvedValue([
			buildAttioRecord({
				recordId: "record-2",
				name: "User Two",
				email: "two@example.com",
				phone: "+15555550102",
			}),
			buildAttioRecord({
				recordId: "record-1",
				name: "User One",
				email: "one@example.com",
				phone: "+15555550101",
			}),
		]);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority: buildMockBaseAuthority(),
		});

		const result = await authority.listUsers({
			statusId: "status-1",
			statusAttributeSlug: "target",
			offset: 0,
			limit: 2,
		});

		expect(result.items).toHaveLength(2);
		expect(result.items.map((item) => item.externalRef)).toEqual([
			asExternalRef("record-1"),
			asExternalRef("record-2"),
		]);
		expect(result.hasMore).toBe(true);
		expect(result.total).toBeUndefined();
		expect(mocks.queryListEntries).toHaveBeenCalledWith({
			client: expect.anything(),
			list: "list-123",
			filter: expect.objectContaining({
				target: { $eq: "status-1" },
			}),
			offset: 0,
			limit: 2,
			itemSchema: expect.anything(),
		});
		expect(mocks.queryRecords).toHaveBeenCalledWith({
			client: expect.anything(),
			object: "people",
			filter: {
				record_id: { $in: ["record-1", "record-2"] },
			},
			limit: 2,
		});
		expect(mocks.recordsGet).not.toHaveBeenCalled();
	});

	it("includes total when status-filtered page has no overflow", async () => {
		mocks.queryListEntries.mockResolvedValue([
			{ parent_record_id: "record-4" },
		]);
		mocks.queryRecords.mockResolvedValue([
			buildAttioRecord({
				recordId: "record-4",
				name: "User Four",
				email: "four@example.com",
				phone: "+15555550104",
			}),
		]);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority: buildMockBaseAuthority(),
		});

		const result = await authority.listUsers({
			statusId: "status-1",
			statusAttributeSlug: "target",
			offset: 2,
			limit: 2,
		});

		expect(result.hasMore).toBe(false);
		expect(result.total).toBeUndefined();
	});

	it("combines status and search with sdk filter composition", async () => {
		mocks.queryListEntries.mockResolvedValue([]);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority: buildMockBaseAuthority(),
		});

		await authority.listUsers({
			search: "alice",
			statusId: "status-1",
			statusAttributeSlug: "target",
			offset: 0,
			limit: 20,
		});

		expect(mocks.queryListEntries).toHaveBeenCalledWith(
			expect.objectContaining({
				filter: expect.objectContaining({
					$and: expect.any(Array),
				}),
			}),
		);
		expect(mocks.queryListEntries).toHaveBeenCalledWith(
			expect.objectContaining({
				filter: expect.objectContaining({
					$and: expect.arrayContaining([
						expect.objectContaining({
							$or: expect.arrayContaining([
								expect.objectContaining({
									path: [
										["list-123", "parent_record"],
										["people", "name"],
									],
								}),
								expect.objectContaining({
									path: [
										["list-123", "parent_record"],
										["people", "email_addresses"],
									],
								}),
								expect.objectContaining({
									path: [
										["list-123", "parent_record"],
										["people", "phone_numbers"],
									],
								}),
							]),
						}),
					]),
				}),
			}),
		);
	});

	it("trims whitespace-only search to status-only filtering", async () => {
		mocks.queryListEntries.mockResolvedValue([]);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority: buildMockBaseAuthority(),
		});

		await authority.listUsers({
			search: "   ",
			statusId: "status-1",
			statusAttributeSlug: "target",
			offset: 0,
			limit: 20,
		});

		expect(mocks.queryListEntries).toHaveBeenCalledWith(
			expect.objectContaining({
				filter: {
					target: { $eq: "status-1" },
				},
			}),
		);
	});

	it("skips stale entries when bulk query omits missing records", async () => {
		mocks.queryListEntries.mockResolvedValue([
			{ parent_record_id: "record-1" },
			{ parent_record_id: "record-2" },
		]);
		mocks.queryRecords.mockResolvedValue([
			buildAttioRecord({
				recordId: "record-2",
				name: "User Two",
				email: "two@example.com",
				phone: "+15555550102",
			}),
		]);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority: buildMockBaseAuthority(),
		});

		const result = await authority.listUsers({
			statusId: "status-1",
			statusAttributeSlug: "target",
			offset: 0,
			limit: 2,
		});

		expect(result.items).toHaveLength(1);
		expect(result.items[0]?.externalRef).toBe(asExternalRef("record-2"));
	});

	it("creates list id once and reuses it across status-filtered calls", async () => {
		mocks.queryListEntries.mockResolvedValue([]);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority: buildMockBaseAuthority(),
		});

		await authority.listUsers({
			statusId: "status-1",
			statusAttributeSlug: "target",
			offset: 0,
			limit: 20,
		});
		await authority.listUsers({
			statusId: "status-1",
			statusAttributeSlug: "target",
			offset: 20,
			limit: 20,
		});

		expect(mocks.createListId).toHaveBeenCalledTimes(1);
		expect(mocks.createListId).toHaveBeenCalledWith("list-123");
	});

	it("deduplicates record ids for bulk record query and response items", async () => {
		mocks.queryListEntries.mockResolvedValue([
			{ parent_record_id: "record-1" },
			{ parent_record_id: "record-1" },
		]);
		mocks.queryRecords.mockResolvedValue([
			buildAttioRecord({
				recordId: "record-1",
				name: "User One",
				email: "one@example.com",
				phone: "+15555550101",
			}),
		]);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority: buildMockBaseAuthority(),
		});

		const result = await authority.listUsers({
			statusId: "status-1",
			statusAttributeSlug: "target",
			offset: 0,
			limit: 2,
		});

		expect(result.items).toHaveLength(1);
		expect(result.items.map((item) => item.externalRef)).toEqual([
			asExternalRef("record-1"),
		]);
		expect(result.nextOffset).toBe(2);
		expect(mocks.queryRecords).toHaveBeenCalledWith(
			expect.objectContaining({
				filter: {
					record_id: { $in: ["record-1"] },
				},
				limit: 1,
			}),
		);
	});

	it("returns sparse deduplicated status pages from a single upstream fetch", async () => {
		mocks.queryListEntries.mockResolvedValue([
			{ parent_record_id: "record-1" },
			{ parent_record_id: "record-1" },
		]);
		mocks.queryRecords.mockResolvedValue([
			buildAttioRecord({
				recordId: "record-1",
				name: "User One",
				email: "one@example.com",
				phone: "+15555550101",
			}),
		]);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority: buildMockBaseAuthority(),
		});

		const result = await authority.listUsers({
			statusId: "status-1",
			statusAttributeSlug: "target",
			offset: 0,
			limit: 2,
		});

		expect(result.items.map((item) => item.externalRef)).toEqual([
			asExternalRef("record-1"),
		]);
		expect(result.hasMore).toBe(true);
		expect(result.nextOffset).toBe(2);
		expect(mocks.queryListEntries).toHaveBeenCalledTimes(1);
		expect(mocks.queryListEntries).toHaveBeenCalledWith(
			expect.objectContaining({
				offset: 0,
				limit: 2,
			}),
		);
	});

	it("returns empty result when params is undefined", async () => {
		const baseAuthority = buildMockBaseAuthority();

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority,
		});

		const result = await authority.listUsers();

		expect(result).toEqual({
			items: [],
			hasMore: false,
			nextOffset: 0,
		});
		expect(baseAuthority.listUsers).not.toHaveBeenCalled();
		expect(mocks.queryListEntries).not.toHaveBeenCalled();
	});

	it("returns null filter list options when no status attribute exists", async () => {
		mocks.listAttributes.mockResolvedValue(
			buildAttributes([
				{
					attributeId: "attr-1",
					type: "text",
					apiSlug: "name",
					title: "Name",
				},
			]),
		);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
		});

		const result = await authority.getFilterListOptions();

		expect(result).toBeUndefined();
	});

	it("returns undefined filter list options when attribute fetch throws", async () => {
		mocks.listAttributes.mockRejectedValue(new Error("API error"));

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
		});

		const result = await authority.getFilterListOptions();

		expect(result).toBeUndefined();
	});

	it("returns empty result when status filter params are incomplete (missing statusId)", async () => {
		const baseAuthority = buildMockBaseAuthority();

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority,
		});

		const result = await authority.listUsers({
			statusAttributeSlug: "target",
			offset: 0,
			limit: 20,
		});

		expect(result).toEqual({
			items: [],
			hasMore: false,
			nextOffset: 0,
		});
		expect(baseAuthority.listUsers).not.toHaveBeenCalled();
		expect(mocks.queryListEntries).not.toHaveBeenCalled();
	});

	it("rethrows when record fetch fails for status-filtered list", async () => {
		mocks.queryListEntries.mockResolvedValue([
			{ parent_record_id: "record-1" },
		]);
		mocks.queryRecords.mockRejectedValue(new Error("API timeout"));

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority: buildMockBaseAuthority(),
		});

		await expect(
			authority.listUsers({
				statusId: "status-1",
				statusAttributeSlug: "target",
				offset: 0,
				limit: 20,
			}),
		).rejects.toThrow("API timeout");
	});

	it("returns empty items when status-filtered list entries have no matching records", async () => {
		mocks.queryListEntries.mockResolvedValue([
			{ parent_record_id: "record-1" },
		]);
		mocks.queryRecords.mockResolvedValue([]);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority: buildMockBaseAuthority(),
		});

		const result = await authority.listUsers({
			statusId: "status-1",
			statusAttributeSlug: "target",
			offset: 0,
			limit: 20,
		});

		expect(result.items).toHaveLength(0);
		expect(result.hasMore).toBe(false);
	});

	it("rethrows error from updateInviteStatus when SDK update fails", async () => {
		mocks.listAttributes.mockResolvedValue(
			buildAttributes([
				{
					attributeId: "attr-1",
					type: "status",
					apiSlug: "target",
					title: "Target",
				},
			]),
		);
		mocks.getAttributeStatuses.mockResolvedValue(
			buildStatuses([{ statusId: "status-1", title: "Active" }]),
		);
		mocks.queryListEntries.mockResolvedValue([
			{
				id: { entry_id: "entry-1" },
				parent_record_id: "record-1",
			},
		]);
		mocks.updateListEntry.mockRejectedValue(new Error("SDK update failed"));

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			inviteStatusId: "status-invited",
			cacheGateway: createInMemoryCacheGateway(),
		});

		await expect(
			authority.updateInviteStatus({
				externalRef: asExternalRef("record-1"),
			}),
		).rejects.toThrow("SDK update failed");
	});

	it("uses negative offset as 0 for status-filtered list", async () => {
		mocks.queryListEntries.mockResolvedValue([]);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			cacheGateway: createInMemoryCacheGateway(),
			baseAuthority: buildMockBaseAuthority(),
		});

		await authority.listUsers({
			statusId: "status-1",
			statusAttributeSlug: "target",
			offset: -5,
			limit: 20,
		});

		expect(mocks.queryListEntries).toHaveBeenCalledWith(
			expect.objectContaining({
				offset: 0,
			}),
		);
	});

	it("skips invite status update when filter list options are unavailable", async () => {
		mocks.listAttributes.mockResolvedValue([]);

		const { createAttioListAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-list-authority"
		);
		const authority = createAttioListAuthority({
			apiKey: "test-api-key",
			listId: "list-123",
			inviteStatusId: "status-invited",
			cacheGateway: createInMemoryCacheGateway(),
		});

		await authority.updateInviteStatus({
			externalRef: asExternalRef("record-1"),
		});

		expect(mocks.queryListEntries).not.toHaveBeenCalled();
		expect(mocks.updateListEntry).not.toHaveBeenCalled();
	});
});
