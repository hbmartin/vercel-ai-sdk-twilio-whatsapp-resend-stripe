import { ObjectId } from "mongodb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoIntroductionRequestRepositoryMongodb } from "@/modules/introductions/infrastructure/mongodb/demo-introduction-request-repository-mongodb";
import { asUserId } from "@/modules/kernel/domain";

const CREATED_REQUEST_ID = "65f1a5b2c3d4e5f607182940";
const LIST_REQUEST_ID = "65f1a5b2c3d4e5f607182941";
const OPEN_REQUEST_ID = "65f1a5b2c3d4e5f607182942";
const CLOSED_REQUEST_ID = "65f1a5b2c3d4e5f607182943";
const DETAIL_REQUEST_ID = "65f1a5b2c3d4e5f607182944";
const MISSING_USER_REQUEST_ID = "65f1a5b2c3d4e5f607182945";
const COUNT_REQUEST_ID = "65f1a5b2c3d4e5f607182946";
const ERROR_REQUEST_ID = "65f1a5b2c3d4e5f607182947";

const mockFindDemoUserById = vi.fn();

vi.mock(
	"@/modules/introductions/infrastructure/mongodb/demo-user-document",
	() => ({
		findDemoUserById: (params: unknown) => mockFindDemoUserById(params),
	}),
);

function createMockRequestsCollection() {
	const findResult = {
		sort: vi.fn().mockReturnThis(),
		toArray: vi.fn().mockResolvedValue([]),
	};

	return {
		insertOne: vi.fn().mockResolvedValue({
			insertedId: { toHexString: () => CREATED_REQUEST_ID },
		}),
		find: vi.fn().mockReturnValue(findResult),
		findOne: vi.fn().mockResolvedValue(null),
		_findResult: findResult,
	};
}

function createMockIntroductionsCollection() {
	const aggregateResult = {
		toArray: vi.fn().mockResolvedValue([]),
	};

	return {
		aggregate: vi.fn().mockReturnValue(aggregateResult),
		_aggregateResult: aggregateResult,
	};
}

function createMockDb(
	requestsCollection: ReturnType<typeof createMockRequestsCollection>,
	introductionsCollection: ReturnType<typeof createMockIntroductionsCollection>,
) {
	return {
		collection: vi.fn((name: string) => {
			if (name === "demo_introduction_requests") {
				return requestsCollection;
			}
			if (name === "demo_introductions") {
				return introductionsCollection;
			}
			throw new Error(`Unexpected collection: ${name}`);
		}),
	};
}

const mockLogger = {
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
};

describe("createDemoIntroductionRequestRepositoryMongodb", () => {
	let requestsCollection: ReturnType<typeof createMockRequestsCollection>;
	let introductionsCollection: ReturnType<
		typeof createMockIntroductionsCollection
	>;
	let repo: ReturnType<typeof createDemoIntroductionRequestRepositoryMongodb>;

	beforeEach(() => {
		vi.clearAllMocks();
		requestsCollection = createMockRequestsCollection();
		introductionsCollection = createMockIntroductionsCollection();
		const mockDb = createMockDb(requestsCollection, introductionsCollection);
		repo = createDemoIntroductionRequestRepositoryMongodb({
			db: mockDb as never,
			logger: mockLogger as never,
		});
		mockFindDemoUserById.mockResolvedValue({
			id: asUserId("requester_1"),
			name: "Requester One",
			email: "requester@example.com",
			phone: "+15550000001",
			kind: "internal",
			status: "active",
			onboardingProfile: undefined,
			onboardingSummary: null,
		});
	});

	it("creates and maps introduction requests", async () => {
		const result = await repo.create({
			requesterUserId: asUserId("requester_1"),
			originalMessages: [{ text: "Need intro", channel: "chat" }],
			structuredCriteria: {},
			notes: "priority",
		});

		expect(result.id).toBe(CREATED_REQUEST_ID);
		expect(result.requesterUserId).toBe("requester_1");
		expect(result.notes).toBe("priority");
		expect(requestsCollection.insertOne).toHaveBeenCalled();
	});

	it("lists requests and summarizes messages", async () => {
		requestsCollection._findResult.toArray.mockResolvedValueOnce([
			{
				_id: { toHexString: () => LIST_REQUEST_ID },
				requesterUserId: "requester_1",
				originalMessages: [{ text: "A".repeat(180), channel: "chat" }],
				structuredCriteria: {},
				notes: null,
				createdAt: "2026-01-01T00:00:00.000Z",
				updatedAt: "2026-01-01T00:00:00.000Z",
			},
		]);

		const result = await repo.list({ openOnly: true });

		expect(result).toHaveLength(1);
		expect(result[0].requesterName).toBe("Requester One");
		expect(result[0].requestSummary.endsWith("...")).toBe(true);
		expect(introductionsCollection.aggregate).toHaveBeenCalledWith([
			{
				$match: {
					requestId: { $in: [LIST_REQUEST_ID] },
				},
			},
			{
				$group: {
					_id: "$requestId",
					count: { $sum: 1 },
				},
			},
		]);
	});

	it("counts only open requests for requester", async () => {
		requestsCollection._findResult.toArray.mockResolvedValueOnce([
			{
				_id: { toHexString: () => OPEN_REQUEST_ID },
				requesterUserId: "requester_1",
				originalMessages: [{ text: "Need intro", channel: "chat" }],
				structuredCriteria: {},
				notes: null,
				createdAt: "2026-01-01T00:00:00.000Z",
				updatedAt: "2026-01-01T00:00:00.000Z",
			},
			{
				_id: { toHexString: () => CLOSED_REQUEST_ID },
				requesterUserId: "requester_1",
				originalMessages: [{ text: "Need intro 2", channel: "chat" }],
				structuredCriteria: {},
				notes: null,
				createdAt: "2026-01-02T00:00:00.000Z",
				updatedAt: "2026-01-02T00:00:00.000Z",
			},
		]);
		introductionsCollection._aggregateResult.toArray.mockResolvedValueOnce([
			{ _id: CLOSED_REQUEST_ID, count: 1 },
		]);

		const count = await repo.countOpenRequestsByRequester({
			requesterUserId: asUserId("requester_1"),
		});

		expect(count).toBe(1);
	});

	it("returns request detail with requester and introduction count", async () => {
		requestsCollection.findOne.mockResolvedValueOnce({
			_id: { toHexString: () => DETAIL_REQUEST_ID },
			requesterUserId: "requester_1",
			originalMessages: [{ text: "Need intro detail", channel: "chat" }],
			structuredCriteria: {},
			notes: null,
			createdAt: "2026-01-03T00:00:00.000Z",
			updatedAt: "2026-01-03T00:00:00.000Z",
		});
		introductionsCollection._aggregateResult.toArray.mockResolvedValueOnce([
			{ _id: DETAIL_REQUEST_ID, count: 2 },
		]);

		const detail = await repo.getDetail({
			requestId: DETAIL_REQUEST_ID,
		});

		const [filterArg] = requestsCollection.findOne.mock.calls[0];
		expect(filterArg._id).toBeInstanceOf(ObjectId);
		expect(filterArg._id.toHexString()).toBe(DETAIL_REQUEST_ID);
		expect(detail).not.toBeNull();
		expect(detail?.request.id).toBe(DETAIL_REQUEST_ID);
		expect(detail?.requester.id).toBe("requester_1");
		expect(detail?.introsMade).toBe(2);
	});

	it("returns null detail when requester cannot be found", async () => {
		requestsCollection.findOne.mockResolvedValueOnce({
			_id: { toHexString: () => MISSING_USER_REQUEST_ID },
			requesterUserId: "requester_missing",
			originalMessages: [{ text: "Need intro detail", channel: "chat" }],
			structuredCriteria: {},
			notes: null,
			createdAt: "2026-01-03T00:00:00.000Z",
			updatedAt: "2026-01-03T00:00:00.000Z",
		});
		mockFindDemoUserById.mockResolvedValueOnce(null);

		const detail = await repo.getDetail({
			requestId: MISSING_USER_REQUEST_ID,
		});

		expect(detail).toBeNull();
	});

	it("returns null detail when request ID is not a valid MongoDB hex ID", async () => {
		const detail = await repo.getDetail({
			requestId: "not-a-valid-object-id",
		});

		expect(detail).toBeNull();
		expect(requestsCollection.findOne).not.toHaveBeenCalled();
		expect(mockLogger.warn).toHaveBeenCalledWith({
			event: "demo.requests.invalid_id_for_get_detail",
			details: { requestId: "not-a-valid-object-id" },
		});
	});

	it("wraps database errors in create", async () => {
		requestsCollection.insertOne.mockRejectedValueOnce(
			new Error("insert failed"),
		);

		await expect(
			repo.create({
				requesterUserId: asUserId("requester_1"),
				originalMessages: [{ text: "Need intro", channel: "chat" }],
				structuredCriteria: {},
				notes: undefined,
			}),
		).rejects.toMatchObject({ code: "database.error" });
	});

	it("wraps database errors in list", async () => {
		requestsCollection.find.mockImplementationOnce(() => {
			throw new Error("find failed");
		});

		await expect(repo.list({ openOnly: true })).rejects.toMatchObject({
			code: "database.error",
		});
	});

	it("wraps database errors in countOpenRequestsByRequester", async () => {
		requestsCollection._findResult.toArray.mockResolvedValueOnce([
			{
				_id: { toHexString: () => COUNT_REQUEST_ID },
				requesterUserId: "requester_1",
				originalMessages: [{ text: "Need intro", channel: "chat" }],
				structuredCriteria: {},
				notes: null,
				createdAt: "2026-01-01T00:00:00.000Z",
				updatedAt: "2026-01-01T00:00:00.000Z",
			},
		]);
		introductionsCollection.aggregate.mockImplementationOnce(() => {
			throw new Error("count failed");
		});

		await expect(
			repo.countOpenRequestsByRequester({
				requesterUserId: asUserId("requester_1"),
			}),
		).rejects.toMatchObject({
			code: "database.error",
		});
	});

	it("wraps database errors in getDetail", async () => {
		requestsCollection.findOne.mockRejectedValueOnce(
			new Error("get detail failed"),
		);

		await expect(
			repo.getDetail({
				requestId: ERROR_REQUEST_ID,
			}),
		).rejects.toMatchObject({
			code: "database.error",
		});
	});
});
