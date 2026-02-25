import { beforeEach, describe, expect, it, vi } from "vitest";
import { normalizedEmailSchema } from "@/modules/kernel";
import { toE164PhoneNumber, toUserName } from "@/modules/kernel/domain";
import {
	asExternalRef,
	externalServiceIdSchema,
} from "@/modules/users/domain/external-service";

const mocks = vi.hoisted(() => {
	const recordsGet = vi.fn();
	const recordsUpdate = vi.fn();
	const recordsQuery = vi.fn();
	const createAttioSdk = vi.fn();
	const searchRecords = vi.fn();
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
		or: vi.fn((...conditions: unknown[]) => ({ $or: conditions })),
		and: vi.fn((...conditions: unknown[]) => ({ $and: conditions })),
		path: vi.fn((segments: unknown[], constraints: unknown) => ({
			path: segments,
			constraints,
		})),
	};

	return {
		createAttioSdk,
		searchRecords,
		extractRecordId,
		getFirstValue,
		value,
		filters,
		recordsGet,
		recordsUpdate,
		recordsQuery,
	};
});

vi.mock("attio-ts-sdk", () => ({
	createAttioSdk: mocks.createAttioSdk,
	searchRecords: mocks.searchRecords,
	extractRecordId: mocks.extractRecordId,
	getFirstValue: mocks.getFirstValue,
	value: mocks.value,
	filters: mocks.filters,
}));

interface BuildAttioRecordParams {
	recordId?: string;
	name?: string;
	email?: string;
	phone?: string;
}

function buildAttioRecord(params: BuildAttioRecordParams) {
	return {
		id: params.recordId ? { record_id: params.recordId } : undefined,
		values: {
			name: params.name ? [{ first_name: params.name }] : [],
			email_addresses: params.email ? [{ email_address: params.email }] : [],
			phone_numbers: params.phone
				? [{ phone_number: params.phone }]
				: ([] as unknown[]),
		},
	};
}

function buildAuthorityUser() {
	return {
		name: toUserName("External User"),
		email: normalizedEmailSchema.parse("external@example.com"),
		phone: toE164PhoneNumber("+15555550123"),
		externalRef: asExternalRef("attio-record-1"),
		externalSource: externalServiceIdSchema.parse("attio"),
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
	});
}

describe("createAttioExternalUserAuthority", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.recordsGet.mockReset();
		mocks.recordsUpdate.mockReset();
		mocks.recordsQuery.mockReset();
		mocks.createAttioSdk.mockReset();
		mocks.searchRecords.mockReset();
		mocks.value.string.mockClear();
		mocks.value.string.mockImplementation((input: string) => [
			{ value: input },
		]);
		mocks.value.email.mockClear();
		mocks.value.email.mockImplementation((input: string) => [
			{ email_address: input },
		]);
		setupMockSdk();
		mocks.searchRecords.mockResolvedValue([]);
		mocks.recordsQuery.mockResolvedValue([]);
		mocks.recordsUpdate.mockResolvedValue(undefined);
	});

	it("creates the SDK with api key and throwOnError", async () => {
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		await authority.listUsers();

		expect(mocks.createAttioSdk).toHaveBeenCalledWith({
			config: {
				apiKey: "attio-api-key",
				throwOnError: true,
			},
		});
	});

	it("authorizes by externalRef when fetched record phone matches", async () => {
		const phone = toE164PhoneNumber("+15555550123");
		mocks.recordsGet.mockResolvedValue(
			buildAttioRecord({
				recordId: "attio-record-1",
				name: "External User",
				email: "external@example.com",
				phone,
			}),
		);
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		const result = await authority.authorizeAndGetUser({
			phone,
			externalRef: asExternalRef("attio-record-1"),
		});

		expect(result).toEqual({
			outcome: "authorized",
			user: {
				name: toUserName("External User"),
				email: normalizedEmailSchema.parse("external@example.com"),
				phone,
				externalRef: asExternalRef("attio-record-1"),
				externalSource: externalServiceIdSchema.parse("attio"),
			},
		});
	});

	it("returns unauthorized when externalRef lookup returns 404", async () => {
		mocks.recordsGet.mockRejectedValue({ status: 404 });
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		const result = await authority.authorizeAndGetUser({
			phone: toE164PhoneNumber("+15555550123"),
			externalRef: asExternalRef("missing-record"),
		});

		expect(result).toEqual({ outcome: "unauthorized" });
	});

	it("returns unauthorized when externalRef record phone mismatches", async () => {
		mocks.recordsGet.mockResolvedValue(
			buildAttioRecord({
				recordId: "attio-record-1",
				name: "External User",
				email: "external@example.com",
				phone: "+15555550199",
			}),
		);
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		const result = await authority.authorizeAndGetUser({
			phone: toE164PhoneNumber("+15555550123"),
			externalRef: asExternalRef("attio-record-1"),
		});

		expect(result).toEqual({ outcome: "unauthorized" });
	});

	it("authorizes by phone only when there is exactly one exact match", async () => {
		const matchPhone = toE164PhoneNumber("+15555550123");
		mocks.searchRecords.mockResolvedValue([
			buildAttioRecord({
				recordId: "attio-record-1",
				name: "Match User",
				email: "match@example.com",
				phone: matchPhone,
			}),
			buildAttioRecord({
				recordId: "attio-record-2",
				name: "Other User",
				email: "other@example.com",
				phone: "+15555550199",
			}),
		]);
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		const result = await authority.authorizeAndGetUser({ phone: matchPhone });

		expect(result).toEqual({
			outcome: "authorized",
			user: expect.objectContaining({
				externalRef: asExternalRef("attio-record-1"),
				phone: matchPhone,
			}),
		});
		expect(mocks.searchRecords).toHaveBeenCalledWith(
			expect.objectContaining({
				query: matchPhone,
				objects: ["people"],
				limit: 25,
			}),
		);
	});

	it("returns unauthorized when phone search has zero exact matches", async () => {
		mocks.searchRecords.mockResolvedValue([
			buildAttioRecord({
				recordId: "attio-record-1",
				name: "Other User",
				email: "other@example.com",
				phone: "+15555550199",
			}),
		]);
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		const result = await authority.authorizeAndGetUser({
			phone: toE164PhoneNumber("+15555550123"),
		});

		expect(result).toEqual({ outcome: "unauthorized" });
	});

	it("returns unauthorized when phone search has multiple exact matches", async () => {
		const phone = toE164PhoneNumber("+15555550123");
		mocks.searchRecords.mockResolvedValue([
			buildAttioRecord({
				recordId: "attio-record-1",
				name: "User One",
				email: "one@example.com",
				phone,
			}),
			buildAttioRecord({
				recordId: "attio-record-2",
				name: "User Two",
				email: "two@example.com",
				phone,
			}),
		]);
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		const result = await authority.authorizeAndGetUser({ phone });

		expect(result).toEqual({ outcome: "unauthorized" });
	});

	it("updates Attio user with expected value payload", async () => {
		const authorityUser = buildAuthorityUser();
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		await authority.updateUser(authorityUser);

		expect(mocks.value.string).toHaveBeenCalledWith(authorityUser.name);
		expect(mocks.value.email).toHaveBeenCalledWith(authorityUser.email);
		expect(mocks.recordsUpdate).toHaveBeenCalledWith({
			object: "people",
			recordId: authorityUser.externalRef,
			values: {
				name: [{ value: authorityUser.name }],
				email_addresses: [{ email_address: authorityUser.email }],
				phone_numbers: [{ original_phone_number: authorityUser.phone }],
			},
		});
	});

	it("no-ops invite status updates", async () => {
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		await expect(
			authority.updateInviteStatus({
				externalRef: asExternalRef("attio-record-1"),
			}),
		).resolves.toBeUndefined();
		expect(mocks.recordsUpdate).not.toHaveBeenCalled();
	});

	it("lists users with hasMore when query returns more than limit", async () => {
		const firstPage = Array.from({ length: 101 }, (_, index) =>
			buildAttioRecord({
				recordId: `attio-record-${index + 1}`,
				name: `User ${index + 1}`,
				email: `user${index + 1}@example.com`,
				phone: `+1555555${(1000 + index).toString().padStart(4, "0")}`,
			}),
		);
		mocks.recordsQuery.mockResolvedValueOnce(firstPage);
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		const result = await authority.listUsers();

		expect(result.items).toHaveLength(100);
		expect(result.items[0]).toEqual({
			name: toUserName("User 1"),
			email: normalizedEmailSchema.parse("user1@example.com"),
			phone: toE164PhoneNumber("+15555551000"),
			externalRef: asExternalRef("attio-record-1"),
			externalSource: externalServiceIdSchema.parse("attio"),
		});
		expect(result.hasMore).toBe(true);
		expect(result.nextOffset).toBe(100);
		expect(result.total).toBeUndefined();
		expect(mocks.recordsQuery).toHaveBeenCalledWith({
			object: "people",
			paginate: false,
			limit: 101,
			offset: 0,
		});
	});

	it("returns total when there are no more results", async () => {
		mocks.recordsQuery.mockResolvedValueOnce([
			buildAttioRecord({
				recordId: "attio-record-1",
				name: "User 1",
				email: "user1@example.com",
				phone: "+15555551000",
			}),
		]);
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		const result = await authority.listUsers();

		expect(result.items).toHaveLength(1);
		expect(result.hasMore).toBe(false);
		expect(result.nextOffset).toBe(1);
		expect(result.total).toBeUndefined();
	});

	it("respects offset and limit", async () => {
		const secondPage = Array.from({ length: 50 }, (_, index) =>
			buildAttioRecord({
				recordId: `attio-record-${index + 101}`,
				name: `User ${index + 101}`,
				email: `user${index + 101}@example.com`,
				phone: `+1555555${(1100 + index).toString().padStart(4, "0")}`,
			}),
		);
		mocks.recordsQuery.mockResolvedValueOnce(secondPage);
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});
		const result = await authority.listUsers({ offset: 100, limit: 50 });

		expect(result.items).toHaveLength(50);
		expect(result.hasMore).toBe(false);
		expect(result.nextOffset).toBe(150);
		expect(result.total).toBeUndefined();
		expect(mocks.recordsQuery).toHaveBeenCalledWith({
			object: "people",
			paginate: false,
			limit: 51,
			offset: 100,
		});
	});

	it("respects custom limit parameter", async () => {
		mocks.recordsQuery.mockResolvedValueOnce([
			buildAttioRecord({
				recordId: "attio-record-1",
				name: "User 1",
				email: "user1@example.com",
				phone: "+15555551000",
			}),
		]);
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		await authority.listUsers({ limit: 25 });

		expect(mocks.recordsQuery).toHaveBeenCalledWith({
			object: "people",
			paginate: false,
			limit: 26,
			offset: 0,
		});
	});

	it("applies sdk filter when search is provided", async () => {
		mocks.recordsQuery.mockResolvedValueOnce([]);
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		await authority.listUsers({ search: "alice" });

		expect(mocks.recordsQuery).toHaveBeenCalledWith(
			expect.objectContaining({
				object: "people",
				offset: 0,
				limit: 101,
				filter: expect.objectContaining({
					$or: expect.any(Array),
				}),
			}),
		);
	});

	it("skips invalid records when listing users", async () => {
		mocks.recordsQuery.mockResolvedValueOnce([
			buildAttioRecord({
				recordId: "attio-record-1",
				name: "User One",
				email: "one@example.com",
				phone: "+15555550111",
			}),
			buildAttioRecord({
				recordId: "attio-record-2",
				name: "Invalid User",
				phone: "+15555550112",
			}),
		]);
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		const result = await authority.listUsers();

		expect(result.items).toHaveLength(1);
		expect(result.items[0]?.externalRef).toBe("attio-record-1");
		expect(result.hasMore).toBe(false);
		expect(result.nextOffset).toBe(2);
		expect(result.total).toBeUndefined();
	});

	it("advances source offset when invalid rows are skipped during pagination", async () => {
		mocks.recordsQuery
			.mockResolvedValueOnce([
				buildAttioRecord({
					recordId: "attio-invalid-1",
					name: "Invalid User",
					phone: "+15555550111",
				}),
				buildAttioRecord({
					recordId: "attio-valid-1",
					name: "Valid User",
					email: "valid@example.com",
					phone: "+15555550112",
				}),
			])
			.mockResolvedValueOnce([
				buildAttioRecord({
					recordId: "attio-valid-1",
					name: "Valid User",
					email: "valid@example.com",
					phone: "+15555550112",
				}),
			]);
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		const result = await authority.listUsers({ limit: 1 });

		expect(result.items).toHaveLength(1);
		expect(result.items[0]?.externalRef).toBe("attio-valid-1");
		expect(result.hasMore).toBe(false);
		expect(result.nextOffset).toBe(2);
		expect(mocks.recordsQuery).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({
				offset: 0,
				limit: 2,
			}),
		);
		expect(mocks.recordsQuery).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				offset: 1,
				limit: 2,
			}),
		);
	});

	it("prefers first_name over full_name for user name", async () => {
		mocks.recordsGet.mockResolvedValue({
			id: { record_id: "attio-record-1" },
			values: {
				name: [{ first_name: "Alice", full_name: "Alice Wonderland" }],
				email_addresses: [{ email_address: "alice@example.com" }],
				phone_numbers: [{ phone_number: "+15555550123" }],
			},
		});
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		const result = await authority.authorizeAndGetUser({
			phone: toE164PhoneNumber("+15555550123"),
			externalRef: asExternalRef("attio-record-1"),
		});

		expect(result).toEqual(
			expect.objectContaining({
				outcome: "authorized",
				user: expect.objectContaining({
					name: toUserName("Alice"),
				}),
			}),
		);
	});

	it("falls back to full_name when first_name is absent", async () => {
		mocks.recordsGet.mockResolvedValue({
			id: { record_id: "attio-record-1" },
			values: {
				name: [{ full_name: "Alice Wonderland" }],
				email_addresses: [{ email_address: "alice@example.com" }],
				phone_numbers: [{ phone_number: "+15555550123" }],
			},
		});
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		const result = await authority.authorizeAndGetUser({
			phone: toE164PhoneNumber("+15555550123"),
			externalRef: asExternalRef("attio-record-1"),
		});

		expect(result).toEqual(
			expect.objectContaining({
				outcome: "authorized",
				user: expect.objectContaining({
					name: toUserName("Alice Wonderland"),
				}),
			}),
		);
	});

	it("throws ConfigurationError when status filtering is requested", async () => {
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		const authority = createAttioExternalUserAuthority({
			apiKey: "attio-api-key",
		});

		await expect(
			authority.listUsers({
				statusId: "status-1",
				statusAttributeSlug: "target",
			}),
		).rejects.toMatchObject({
			name: "ConfigurationError",
		});
	});
});
