import { ObjectId } from "mongodb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { asIntroductionRequestId } from "@/modules/introductions/domain";
import { createDemoIntroductionRepositoryMongodb } from "@/modules/introductions/infrastructure/mongodb/demo-introduction-repository-mongodb";
import { asUserId, isAppError } from "@/modules/kernel/domain";

const INTRODUCTION_ID_1 = "65f1a5b2c3d4e5f607182930";
const INTRODUCTION_ID_2 = "65f1a5b2c3d4e5f607182931";

function createMockCollection() {
	const findResult = {
		toArray: vi.fn().mockResolvedValue([]),
	};

	return {
		find: vi.fn().mockReturnValue(findResult),
		findOne: vi.fn().mockResolvedValue(null),
		insertOne: vi.fn().mockResolvedValue({
			insertedId: { toHexString: () => INTRODUCTION_ID_1 },
		}),
		updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
		_findResult: findResult,
	};
}

function createMockDb(mockCollection: ReturnType<typeof createMockCollection>) {
	return {
		collection: vi.fn().mockReturnValue(mockCollection),
	};
}

const mockLogger = {
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
};

describe("createDemoIntroductionRepositoryMongodb", () => {
	let mockCollection: ReturnType<typeof createMockCollection>;
	let repo: ReturnType<typeof createDemoIntroductionRepositoryMongodb>;

	beforeEach(() => {
		vi.clearAllMocks();
		mockCollection = createMockCollection();
		const mockDb = createMockDb(mockCollection);
		repo = createDemoIntroductionRepositoryMongodb({
			db: mockDb as never,
			logger: mockLogger as never,
		});
	});

	describe("reserve", () => {
		it("creates introduction when no existing pair", async () => {
			mockCollection.findOne.mockResolvedValueOnce(null);

			const result = await repo.reserve({
				requestId: asIntroductionRequestId("req_001"),
				createdByAdminId: asUserId("admin_001"),
				user1Id: asUserId("user_1"),
				user2Id: asUserId("user_2"),
				aiIntro: "AI generated intro",
				editedIntro: "Edited intro",
				promptVersion: 1,
			});

			expect(result.outcome).toBe("created");
			if (result.outcome === "created") {
				expect(result.introduction.user1Id).toBe("user_1");
				expect(result.introduction.user2Id).toBe("user_2");
			}
			expect(mockCollection.insertOne).toHaveBeenCalled();
		});

		it("returns conflict when pair already exists", async () => {
			mockCollection.findOne.mockResolvedValueOnce({
				createdAt: "2025-06-01T00:00:00Z",
			});

			const result = await repo.reserve({
				requestId: asIntroductionRequestId("req_002"),
				createdByAdminId: asUserId("admin_001"),
				user1Id: asUserId("user_1"),
				user2Id: asUserId("user_2"),
				aiIntro: "text",
				editedIntro: "text",
				promptVersion: 1,
			});

			expect(result.outcome).toBe("conflict");
			expect(mockCollection.insertOne).not.toHaveBeenCalled();
		});

		it("checks for duplicates regardless of user order", async () => {
			mockCollection.findOne.mockResolvedValueOnce(null);

			await repo.reserve({
				requestId: asIntroductionRequestId("req_order"),
				createdByAdminId: asUserId("admin_001"),
				user1Id: asUserId("user_b"),
				user2Id: asUserId("user_a"),
				aiIntro: "text",
				editedIntro: "text",
				promptVersion: 1,
			});

			expect(mockCollection.findOne).toHaveBeenCalledWith({
				$or: [
					{ pairKey: "user_a::user_b" },
					{ user1Id: "user_b", user2Id: "user_a" },
					{ user1Id: "user_a", user2Id: "user_b" },
				],
			});
		});

		it("wraps database failures in app errors", async () => {
			mockCollection.findOne.mockRejectedValueOnce(new Error("mongo down"));

			await expect(
				repo.reserve({
					requestId: asIntroductionRequestId("req_db_error"),
					createdByAdminId: asUserId("admin_001"),
					user1Id: asUserId("user_1"),
					user2Id: asUserId("user_2"),
					aiIntro: "text",
					editedIntro: "text",
					promptVersion: 1,
				}),
			).rejects.toMatchObject({ code: "database.error" });
		});
	});

	describe("getByPair", () => {
		it("returns null when no match", async () => {
			const result = await repo.getByPair({
				user1Id: asUserId("user_1"),
				user2Id: asUserId("user_2"),
			});
			expect(result).toBeNull();
		});

		it("uses pair-key lookup for symmetric matching", async () => {
			mockCollection.findOne.mockResolvedValueOnce(null);

			await repo.getByPair({
				user1Id: asUserId("user_z"),
				user2Id: asUserId("user_a"),
			});

			expect(mockCollection.findOne).toHaveBeenCalledWith({
				$or: [
					{ pairKey: "user_a::user_z" },
					{ user1Id: "user_z", user2Id: "user_a" },
					{ user1Id: "user_a", user2Id: "user_z" },
				],
			});
		});

		it("returns database errors that satisfy app-error checks", async () => {
			expect.assertions(1);
			mockCollection.findOne.mockRejectedValueOnce(new Error("bad mongo"));

			try {
				await repo.getByPair({
					user1Id: asUserId("a"),
					user2Id: asUserId("b"),
				});
			} catch (error) {
				expect(isAppError(error)).toBe(true);
			}
		});
	});

	describe("updateEmailIds", () => {
		it("updates email IDs when values are provided", async () => {
			await repo.updateEmailIds({
				introductionId: INTRODUCTION_ID_1,
				user1EmailId: "email_1",
				user2EmailId: "email_2",
			});

			const [filterArg, updateArg] = mockCollection.updateOne.mock.calls[0];
			expect(filterArg._id).toBeInstanceOf(ObjectId);
			expect(filterArg._id.toHexString()).toBe(INTRODUCTION_ID_1);
			expect(updateArg).toEqual({
				$set: {
					user1EmailId: "email_1",
					user2EmailId: "email_2",
				},
			});
		});

		it("does not update when email IDs are not provided", async () => {
			await repo.updateEmailIds({
				introductionId: INTRODUCTION_ID_1,
			});

			expect(mockCollection.updateOne).not.toHaveBeenCalled();
		});

		it("does not update when introduction ID is not a valid MongoDB hex ID", async () => {
			await repo.updateEmailIds({
				introductionId: "invalid-introduction-id",
				user1EmailId: "email_1",
			});

			expect(mockCollection.updateOne).not.toHaveBeenCalled();
			expect(mockLogger.warn).toHaveBeenCalledWith({
				event: "demo.introductions.invalid_id_for_update_email_ids",
				details: { introductionId: "invalid-introduction-id" },
			});
		});

		it("wraps update failures in app errors", async () => {
			expect.assertions(1);
			mockCollection.updateOne.mockRejectedValueOnce(
				new Error("update failed"),
			);

			try {
				await repo.updateEmailIds({
					introductionId: INTRODUCTION_ID_1,
					user1EmailId: "email_1",
				});
			} catch (error) {
				expect(isAppError(error)).toBe(true);
			}
		});
	});

	describe("updateIntroText", () => {
		it("updates intro text", async () => {
			await repo.updateIntroText({
				introductionId: INTRODUCTION_ID_2,
				aiIntro: "AI intro",
				editedIntro: "Edited intro",
			});

			const [filterArg, updateArg] = mockCollection.updateOne.mock.calls[0];
			expect(filterArg._id).toBeInstanceOf(ObjectId);
			expect(filterArg._id.toHexString()).toBe(INTRODUCTION_ID_2);
			expect(updateArg).toEqual({
				$set: {
					aiIntro: "AI intro",
					editedIntro: "Edited intro",
				},
			});
		});

		it("does not update intro text when introduction ID is invalid", async () => {
			await repo.updateIntroText({
				introductionId: "invalid-introduction-id",
				aiIntro: "AI intro",
				editedIntro: "Edited intro",
			});

			expect(mockCollection.updateOne).not.toHaveBeenCalled();
			expect(mockLogger.warn).toHaveBeenCalledWith({
				event: "demo.introductions.invalid_id_for_update_intro_text",
				details: { introductionId: "invalid-introduction-id" },
			});
		});

		it("wraps intro text update failures in app errors", async () => {
			expect.assertions(1);
			mockCollection.updateOne.mockRejectedValueOnce(
				new Error("update failed"),
			);

			try {
				await repo.updateIntroText({
					introductionId: INTRODUCTION_ID_2,
					aiIntro: "AI intro",
					editedIntro: "Edited intro",
				});
			} catch (error) {
				expect(isAppError(error)).toBe(true);
			}
		});
	});

	describe("listIntroducedCandidatesForRequester", () => {
		it("returns introduced candidates", async () => {
			mockCollection._findResult.toArray.mockResolvedValueOnce([
				{
					user1Id: "requester",
					user2Id: "candidate_a",
					createdAt: "2025-06-01T00:00:00Z",
				},
			]);

			const result = await repo.listIntroducedCandidatesForRequester({
				requesterUserId: asUserId("requester"),
			});

			expect(result).toHaveLength(1);
			expect(result[0].candidateUserId).toBe("candidate_a");
		});

		it("filters by candidate IDs when provided", async () => {
			await repo.listIntroducedCandidatesForRequester({
				requesterUserId: asUserId("requester"),
				candidateUserIds: [asUserId("c1"), asUserId("c2")],
			});

			const filterArg = mockCollection.find.mock.calls[0][0];
			expect(filterArg.$or).toBeDefined();
			expect(filterArg.$or).toHaveLength(2);
		});

		it("wraps list query failures in app errors", async () => {
			mockCollection.find.mockImplementationOnce(() => {
				throw new Error("query failed");
			});

			await expect(
				repo.listIntroducedCandidatesForRequester({
					requesterUserId: asUserId("requester"),
				}),
			).rejects.toMatchObject({ code: "database.error" });
		});
	});
});
