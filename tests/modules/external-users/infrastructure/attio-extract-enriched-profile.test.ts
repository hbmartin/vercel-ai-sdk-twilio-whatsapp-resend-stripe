import { beforeEach, describe, expect, it, vi } from "vitest";
import { asExternalRef } from "@/modules/users/domain/external-service";

const mocks = vi.hoisted(() => {
	const recordsGet = vi.fn();
	const createAttioSdk = vi.fn();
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
		contains: vi.fn(),
		eq: vi.fn(),
		or: vi.fn(),
		and: vi.fn(),
		path: vi.fn(),
	};
	const searchRecords = vi.fn();

	return {
		createAttioSdk,
		extractRecordId,
		getFirstValue,
		value,
		filters,
		searchRecords,
		recordsGet,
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

function setupMockSdk() {
	mocks.createAttioSdk.mockReturnValue({
		client: { mocked: true },
		records: {
			get: mocks.recordsGet,
			update: vi.fn(),
			query: vi.fn().mockResolvedValue([]),
		},
	});
}

describe("getEnrichedProfile (extractEnrichedProfile)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.recordsGet.mockReset();
		mocks.createAttioSdk.mockReset();
		setupMockSdk();
	});

	async function getAuthority() {
		const { createAttioExternalUserAuthority } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);
		return createAttioExternalUserAuthority({ apiKey: "test-key" });
	}

	it("extracts text values", async () => {
		mocks.recordsGet.mockResolvedValue({
			id: { record_id: "rec-1" },
			values: {
				job_title: [{ value: "Partner" }],
				name: [{ first_name: "Alice" }],
				email_addresses: [{ email_address: "a@b.com" }],
				phone_numbers: [{ phone_number: "+15555550123" }],
			},
		});
		const authority = await getAuthority();

		const result = await authority.getEnrichedProfile?.({
			externalRef: asExternalRef("rec-1"),
		});

		expect(result).toEqual({ "Job Title": "Partner" });
	});

	it("extracts location values", async () => {
		mocks.recordsGet.mockResolvedValue({
			id: { record_id: "rec-1" },
			values: {
				primary_location: [{ locality: "San Francisco", region: "CA" }],
				name: [{ first_name: "Alice" }],
				email_addresses: [{ email_address: "a@b.com" }],
				phone_numbers: [{ phone_number: "+15555550123" }],
			},
		});
		const authority = await getAuthority();

		const result = await authority.getEnrichedProfile?.({
			externalRef: asExternalRef("rec-1"),
		});

		expect(result).toEqual({
			"Primary Location": "San Francisco, CA",
		});
	});

	it("extracts select values", async () => {
		mocks.recordsGet.mockResolvedValue({
			id: { record_id: "rec-1" },
			values: {
				industry: [{ option: { title: "Venture Capital" } }],
				name: [{ first_name: "Alice" }],
				email_addresses: [{ email_address: "a@b.com" }],
				phone_numbers: [{ phone_number: "+15555550123" }],
			},
		});
		const authority = await getAuthority();

		const result = await authority.getEnrichedProfile?.({
			externalRef: asExternalRef("rec-1"),
		});

		expect(result).toEqual({ Industry: "Venture Capital" });
	});

	it("extracts multiple value types at once", async () => {
		mocks.recordsGet.mockResolvedValue({
			id: { record_id: "rec-1" },
			values: {
				job_title: [{ value: "Managing Director" }],
				primary_location: [{ locality: "NYC", region: "NY" }],
				industry: [{ option: { title: "Finance" } }],
				name: [{ first_name: "Alice" }],
				email_addresses: [{ email_address: "a@b.com" }],
				phone_numbers: [{ phone_number: "+15555550123" }],
			},
		});
		const authority = await getAuthority();

		const result = await authority.getEnrichedProfile?.({
			externalRef: asExternalRef("rec-1"),
		});

		expect(result).toEqual({
			"Job Title": "Managing Director",
			"Primary Location": "NYC, NY",
			Industry: "Finance",
		});
	});

	it("excludes identity fields (name, email_addresses, phone_numbers)", async () => {
		mocks.recordsGet.mockResolvedValue({
			id: { record_id: "rec-1" },
			values: {
				name: [{ first_name: "Alice" }],
				email_addresses: [{ email_address: "a@b.com" }],
				phone_numbers: [{ phone_number: "+15555550123" }],
				job_title: [{ value: "CEO" }],
			},
		});
		const authority = await getAuthority();

		const result = await authority.getEnrichedProfile?.({
			externalRef: asExternalRef("rec-1"),
		});

		expect(result).toEqual({ "Job Title": "CEO" });
		expect(result).not.toHaveProperty("Name");
		expect(result).not.toHaveProperty("Email Addresses");
		expect(result).not.toHaveProperty("Phone Numbers");
	});

	it("skips empty value arrays", async () => {
		mocks.recordsGet.mockResolvedValue({
			id: { record_id: "rec-1" },
			values: {
				job_title: [],
				name: [{ first_name: "Alice" }],
				email_addresses: [{ email_address: "a@b.com" }],
				phone_numbers: [{ phone_number: "+15555550123" }],
			},
		});
		const authority = await getAuthority();

		const result = await authority.getEnrichedProfile?.({
			externalRef: asExternalRef("rec-1"),
		});

		expect(result).toEqual({});
	});

	it("skips unrecognizable value shapes", async () => {
		mocks.recordsGet.mockResolvedValue({
			id: { record_id: "rec-1" },
			values: {
				some_weird_field: [{ nested: { deeply: true } }],
				name: [{ first_name: "Alice" }],
				email_addresses: [{ email_address: "a@b.com" }],
				phone_numbers: [{ phone_number: "+15555550123" }],
			},
		});
		const authority = await getAuthority();

		const result = await authority.getEnrichedProfile?.({
			externalRef: asExternalRef("rec-1"),
		});

		expect(result).toEqual({});
	});

	it("formats slug to title case", async () => {
		const { formatAttributeKey } = await import(
			"@/modules/external-users/infrastructure/attio-external-user-authority"
		);

		expect(formatAttributeKey("job_title")).toBe("Job Title");
		expect(formatAttributeKey("primary_location")).toBe("Primary Location");
		expect(formatAttributeKey("industry")).toBe("Industry");
		expect(formatAttributeKey("some_long_attribute_name")).toBe(
			"Some Long Attribute Name",
		);
	});

	it("handles partial location (locality only)", async () => {
		mocks.recordsGet.mockResolvedValue({
			id: { record_id: "rec-1" },
			values: {
				primary_location: [{ locality: "London" }],
				name: [{ first_name: "Alice" }],
				email_addresses: [{ email_address: "a@b.com" }],
				phone_numbers: [{ phone_number: "+15555550123" }],
			},
		});
		const authority = await getAuthority();

		const result = await authority.getEnrichedProfile?.({
			externalRef: asExternalRef("rec-1"),
		});

		expect(result).toEqual({ "Primary Location": "London" });
	});

	it("returns null for 404", async () => {
		mocks.recordsGet.mockRejectedValue({ status: 404 });
		const authority = await getAuthority();

		const result = await authority.getEnrichedProfile?.({
			externalRef: asExternalRef("missing"),
		});

		expect(result).toBeNull();
	});

	it("returns null for non-404 errors", async () => {
		mocks.recordsGet.mockRejectedValue(new Error("network failure"));
		const authority = await getAuthority();

		const result = await authority.getEnrichedProfile?.({
			externalRef: asExternalRef("rec-1"),
		});

		expect(result).toBeNull();
	});
});
