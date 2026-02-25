import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoCandidateRepositoryMongodb } from "@/modules/introductions/infrastructure/mongodb/demo-candidate-repository-mongodb";
import { asUserId } from "@/modules/kernel/domain";

function createMockCollection() {
	const findResult = {
		limit: vi.fn().mockReturnThis(),
		toArray: vi.fn().mockResolvedValue([]),
	};

	return {
		find: vi.fn().mockReturnValue(findResult),
		findOne: vi.fn().mockResolvedValue(null),
		_findResult: findResult,
	};
}

function createMockDb(mockCollection: ReturnType<typeof createMockCollection>) {
	return {
		collection: vi.fn().mockReturnValue(mockCollection),
	};
}

function makeDemoUserDoc(params: {
	userId: string;
	name: string;
	email: string;
}) {
	return {
		_id: { toHexString: () => params.userId },
		userId: params.userId,
		name: params.name,
		email: params.email,
		phone: "+15550001001",
		kind: "internal",
		status: "active",
		onboardingProfile: null,
		onboardingSummary: null,
	};
}

const mockLogger = {
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
};

describe("createDemoCandidateRepositoryMongodb", () => {
	let mockCollection: ReturnType<typeof createMockCollection>;
	let repo: ReturnType<typeof createDemoCandidateRepositoryMongodb>;

	beforeEach(() => {
		vi.clearAllMocks();
		mockCollection = createMockCollection();
		const mockDb = createMockDb(mockCollection);
		repo = createDemoCandidateRepositoryMongodb({
			db: mockDb as never,
			logger: mockLogger as never,
		});
	});

	describe("searchInternalByName", () => {
		it("returns empty array for empty query", async () => {
			const result = await repo.searchInternalByName({
				query: "   ",
				limit: 10,
				excludeUserId: asUserId("user_1"),
			});

			expect(result).toEqual([]);
			expect(mockCollection.find).not.toHaveBeenCalled();
		});

		it("searches by name regex and excludes user", async () => {
			const doc = makeDemoUserDoc({
				userId: "demo_alice_001",
				name: "Demo Alice",
				email: "demo-alice@example.com",
			});
			mockCollection._findResult.toArray.mockResolvedValueOnce([doc]);

			const result = await repo.searchInternalByName({
				query: "Alice",
				limit: 10,
				excludeUserId: asUserId("other_user"),
			});

			expect(mockCollection.find).toHaveBeenCalledWith({
				name: { $regex: "Alice", $options: "i" },
				userId: { $ne: "other_user" },
			});
			expect(mockCollection._findResult.limit).toHaveBeenCalledWith(10);
			expect(result).toHaveLength(1);
			expect(result[0].name).toBe("Demo Alice");
		});

		it("escapes regex metacharacters in user query", async () => {
			await repo.searchInternalByName({
				query: "A.*(lice)",
				limit: 10,
				excludeUserId: asUserId("other_user"),
			});

			expect(mockCollection.find).toHaveBeenCalledWith({
				name: { $regex: "A\\.\\*\\(lice\\)", $options: "i" },
				userId: { $ne: "other_user" },
			});
		});

		it("wraps database errors for internal search", async () => {
			mockCollection.find.mockImplementationOnce(() => {
				throw new Error("search failed");
			});

			await expect(
				repo.searchInternalByName({
					query: "Alice",
					limit: 10,
					excludeUserId: asUserId("other_user"),
				}),
			).rejects.toMatchObject({ code: "database.error" });
		});
	});

	describe("listByEmails", () => {
		it("returns empty array for empty email list", async () => {
			const result = await repo.listByEmails({ emails: [] });
			expect(result).toEqual([]);
			expect(mockCollection.find).not.toHaveBeenCalled();
		});

		it("queries by email using $in", async () => {
			const doc = makeDemoUserDoc({
				userId: "demo_bob_002",
				name: "Demo Bob",
				email: "demo-bob@example.com",
			});
			mockCollection._findResult.toArray.mockResolvedValueOnce([doc]);

			const result = await repo.listByEmails({
				emails: ["demo-bob@example.com" as never],
			});

			expect(mockCollection.find).toHaveBeenCalledWith({
				email: { $in: ["demo-bob@example.com"] },
			});
			expect(result).toHaveLength(1);
		});

		it("wraps database errors for listByEmails", async () => {
			mockCollection.find.mockImplementationOnce(() => {
				throw new Error("list failed");
			});

			await expect(
				repo.listByEmails({
					emails: ["demo-bob@example.com" as never],
				}),
			).rejects.toMatchObject({ code: "database.error" });
		});
	});

	describe("getById", () => {
		it("returns null when not found", async () => {
			const result = await repo.getById({
				userId: asUserId("nonexistent"),
			});
			expect(result).toBeNull();
		});

		it("returns user when found", async () => {
			const doc = makeDemoUserDoc({
				userId: "demo_carol_003",
				name: "Demo Carol",
				email: "demo-carol@example.com",
			});
			// The getById goes through findDemoUserById which uses getDemoUsersCollection
			// Since we mock at the db.collection level, we need the findOne to work
			mockCollection.findOne.mockResolvedValueOnce(doc);

			const result = await repo.getById({
				userId: asUserId("demo_carol_003"),
			});

			expect(result).not.toBeNull();
			expect(result?.name).toBe("Demo Carol");
		});

		it("wraps database errors for getById", async () => {
			mockCollection.findOne.mockRejectedValueOnce(new Error("lookup failed"));

			await expect(
				repo.getById({
					userId: asUserId("demo_carol_003"),
				}),
			).rejects.toMatchObject({ code: "database.error" });
		});
	});
});
