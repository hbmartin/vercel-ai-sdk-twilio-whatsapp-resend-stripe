import { eq } from "drizzle-orm";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import {
	asIntroductionId,
	asIntroductionRequestId,
} from "@/modules/introductions/domain";
import { createIntroductionCandidateRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/introduction-candidate-repository-drizzle";
import { createIntroductionRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/introduction-repository-drizzle";
import { createIntroductionRequestRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/introduction-request-repository-drizzle";
import type { NormalizedEmail } from "@/modules/kernel";
import {
	asUserId,
	toE164PhoneNumber,
	toUserName,
} from "@/modules/kernel/domain";
import {
	introductionRequest as introductionRequestTable,
	introduction as introductionTable,
} from "@/modules/kernel/infrastructure/db/schema";
import { createUserRepository } from "@/modules/users/infrastructure/drizzle/user-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

function createRandomUserInput() {
	const idSuffix = crypto.randomUUID().slice(0, 8);
	const phone = `+1${Math.floor(Math.random() * 9_000_000_000 + 1_000_000_000)}`;
	return {
		kind: "internal" as const,
		name: toUserName(`Intro User ${idSuffix}`),
		email: `intro-${idSuffix}@example.com`.toLowerCase() as NormalizedEmail,
		phone: toE164PhoneNumber(phone),
		hashedPassword: `hashed-${idSuffix}`,
	};
}

describe("introduction repositories (drizzle integration)", () => {
	const testDb = createPgliteTestDatabase();
	let db: Awaited<typeof testDb>;

	beforeAll(async () => {
		db = await testDb;
	});

	beforeEach(async () => {
		await db.truncate();
	});

	afterAll(async () => {
		await db.close();
	});

	it("counts open requests as requests with zero introductions", async () => {
		const userRepository = createUserRepository({ db: db.db });
		const requestRepository = createIntroductionRequestRepositoryDrizzle({
			db: db.db,
		});
		const introductionRepository = createIntroductionRepositoryDrizzle({
			db: db.db,
		});

		const requester = await userRepository.create(createRandomUserInput());
		const candidateA = await userRepository.create(createRandomUserInput());
		const candidateB = await userRepository.create(createRandomUserInput());

		const requestOne = await requestRepository.create({
			requesterUserId: requester.id,
			originalMessages: [{ text: "request one", channel: "chat" }],
			structuredCriteria: { industry: "fintech" },
		});
		await requestRepository.create({
			requesterUserId: requester.id,
			originalMessages: [{ text: "request two", channel: "chat" }],
			structuredCriteria: { industry: "climate" },
		});

		await introductionRepository.reserve({
			requestId: requestOne.id,
			createdByAdminId: candidateB.id,
			user1Id: requester.id < candidateA.id ? requester.id : candidateA.id,
			user2Id: requester.id < candidateA.id ? candidateA.id : requester.id,
			aiIntro: "AI intro",
			editedIntro:
				"This is a long enough edited introduction message to satisfy the minimum character requirements for sending successfully.",
			promptVersion: 1,
		});

		const openCount = await requestRepository.countOpenRequestsByRequester({
			requesterUserId: requester.id,
		});
		const openRequests = await requestRepository.list({ openOnly: true });

		expect(openCount).toBe(1);
		expect(openRequests).toHaveLength(1);
		expect(openRequests[0]?.introsMade).toBe(0);
	});

	it("returns requesterUserId across create, list, and detail", async () => {
		const userRepository = createUserRepository({ db: db.db });
		const requestRepository = createIntroductionRequestRepositoryDrizzle({
			db: db.db,
		});

		const requester = await userRepository.create(createRandomUserInput());
		const createdRequest = await requestRepository.create({
			requesterUserId: requester.id,
			originalMessages: [{ text: "request", channel: "chat" }],
			structuredCriteria: { focus: "type-safety" },
		});

		const listedRequests = await requestRepository.list({ openOnly: false });
		const detail = await requestRepository.getDetail({
			requestId: createdRequest.id,
		});

		expect(createdRequest.requesterUserId).toBe(requester.id);
		expect(listedRequests[0]?.requesterUserId).toBe(requester.id);
		expect(detail?.request.requesterUserId).toBe(requester.id);
		expect(detail?.requester.id).toBe(requester.id);
	});

	it("filters list by requesterUserId at SQL level", async () => {
		const userRepository = createUserRepository({ db: db.db });
		const requestRepository = createIntroductionRequestRepositoryDrizzle({
			db: db.db,
		});

		const requesterA = await userRepository.create(createRandomUserInput());
		const requesterB = await userRepository.create(createRandomUserInput());

		await requestRepository.create({
			requesterUserId: requesterA.id,
			originalMessages: [{ text: "request from A", channel: "chat" }],
			structuredCriteria: { industry: "fintech" },
		});
		await requestRepository.create({
			requesterUserId: requesterB.id,
			originalMessages: [{ text: "request from B", channel: "chat" }],
			structuredCriteria: { industry: "climate" },
		});
		await requestRepository.create({
			requesterUserId: requesterA.id,
			originalMessages: [{ text: "second request from A", channel: "chat" }],
			structuredCriteria: { industry: "health" },
		});

		const allRequests = await requestRepository.list({ openOnly: false });
		const filteredA = await requestRepository.list({
			openOnly: false,
			requesterUserId: requesterA.id,
		});
		const filteredB = await requestRepository.list({
			openOnly: false,
			requesterUserId: requesterB.id,
		});

		expect(allRequests).toHaveLength(3);
		expect(filteredA).toHaveLength(2);
		expect(filteredA.every((r) => r.requesterUserId === requesterA.id)).toBe(
			true,
		);
		expect(filteredB).toHaveLength(1);
		expect(filteredB[0]?.requesterUserId).toBe(requesterB.id);
	});

	it("enforces unique pair reserve and returns conflict date", async () => {
		const userRepository = createUserRepository({ db: db.db });
		const requestRepository = createIntroductionRequestRepositoryDrizzle({
			db: db.db,
		});
		const introductionRepository = createIntroductionRepositoryDrizzle({
			db: db.db,
		});

		const requester = await userRepository.create(createRandomUserInput());
		const candidate = await userRepository.create(createRandomUserInput());
		const admin = await userRepository.create(createRandomUserInput());
		const requestOne = await requestRepository.create({
			requesterUserId: requester.id,
			originalMessages: [{ text: "request one", channel: "chat" }],
			structuredCriteria: {},
		});
		const requestTwo = await requestRepository.create({
			requesterUserId: requester.id,
			originalMessages: [{ text: "request two", channel: "chat" }],
			structuredCriteria: {},
		});

		const user1Id = requester.id < candidate.id ? requester.id : candidate.id;
		const user2Id = requester.id < candidate.id ? candidate.id : requester.id;

		const first = await introductionRepository.reserve({
			requestId: requestOne.id,
			createdByAdminId: admin.id,
			user1Id,
			user2Id,
			aiIntro: "First AI",
			editedIntro:
				"This is a long enough edited introduction message to satisfy the minimum character requirements for sending successfully.",
			promptVersion: 1,
		});
		const second = await introductionRepository.reserve({
			requestId: requestTwo.id,
			createdByAdminId: admin.id,
			user1Id,
			user2Id,
			aiIntro: "Second AI",
			editedIntro:
				"This is another long introduction message that should not send because the pair already exists in storage.",
			promptVersion: 1,
		});

		expect(first.outcome).toBe("created");
		expect(second.outcome).toBe("conflict");
		if (second.outcome === "conflict") {
			expect(second.introducedAt).toBeInstanceOf(Date);
		}
	});

	it("returns introduced candidate lookup for requester", async () => {
		const userRepository = createUserRepository({ db: db.db });
		const requestRepository = createIntroductionRequestRepositoryDrizzle({
			db: db.db,
		});
		const introductionRepository = createIntroductionRepositoryDrizzle({
			db: db.db,
		});

		const requester = await userRepository.create(createRandomUserInput());
		const candidate = await userRepository.create(createRandomUserInput());
		const admin = await userRepository.create(createRandomUserInput());
		const request = await requestRepository.create({
			requesterUserId: requester.id,
			originalMessages: [{ text: "request", channel: "chat" }],
			structuredCriteria: {},
		});

		await introductionRepository.reserve({
			requestId: request.id,
			createdByAdminId: admin.id,
			user1Id: requester.id < candidate.id ? requester.id : candidate.id,
			user2Id: requester.id < candidate.id ? candidate.id : requester.id,
			aiIntro: "AI",
			editedIntro:
				"This is a long enough edited introduction message to satisfy the minimum character requirements for sending successfully.",
			promptVersion: 1,
		});

		const lookup =
			await introductionRepository.listIntroducedCandidatesForRequester({
				requesterUserId: requester.id,
				candidateUserIds: [candidate.id],
			});

		expect(lookup).toHaveLength(1);
		expect(lookup[0]?.candidateUserId).toBe(candidate.id);
		expect(lookup[0]?.introducedAt).toBeInstanceOf(Date);
	});

	it("patches email IDs on existing introduction rows", async () => {
		const userRepository = createUserRepository({ db: db.db });
		const requestRepository = createIntroductionRequestRepositoryDrizzle({
			db: db.db,
		});
		const introductionRepository = createIntroductionRepositoryDrizzle({
			db: db.db,
		});

		const requester = await userRepository.create(createRandomUserInput());
		const candidate = await userRepository.create(createRandomUserInput());
		const admin = await userRepository.create(createRandomUserInput());
		const request = await requestRepository.create({
			requesterUserId: requester.id,
			originalMessages: [{ text: "request", channel: "chat" }],
			structuredCriteria: {},
		});

		const reserve = await introductionRepository.reserve({
			requestId: request.id,
			createdByAdminId: admin.id,
			user1Id: requester.id < candidate.id ? requester.id : candidate.id,
			user2Id: requester.id < candidate.id ? candidate.id : requester.id,
			aiIntro: "AI",
			editedIntro:
				"This is a long enough edited introduction message to satisfy the minimum character requirements for sending successfully.",
			promptVersion: 1,
		});
		expect(reserve.outcome).toBe("created");
		if (reserve.outcome !== "created") {
			return;
		}

		await introductionRepository.updateEmailIds({
			introductionId: reserve.introduction.id,
			user1EmailId: "email-user1",
			user2EmailId: "email-user2",
		});

		const stored = await introductionRepository.getByPair({
			user1Id: reserve.introduction.user1Id,
			user2Id: reserve.introduction.user2Id,
		});

		expect(stored?.user1EmailId).toBe("email-user1");
		expect(stored?.user2EmailId).toBe("email-user2");
	});

	it("lists all introduced candidates without candidateUserIds filter", async () => {
		const userRepository = createUserRepository({ db: db.db });
		const requestRepository = createIntroductionRequestRepositoryDrizzle({
			db: db.db,
		});
		const introductionRepository = createIntroductionRepositoryDrizzle({
			db: db.db,
		});

		const requester = await userRepository.create(createRandomUserInput());
		const candidateA = await userRepository.create(createRandomUserInput());
		const candidateB = await userRepository.create(createRandomUserInput());
		const admin = await userRepository.create(createRandomUserInput());
		const request = await requestRepository.create({
			requesterUserId: requester.id,
			originalMessages: [{ text: "request", channel: "chat" }],
			structuredCriteria: {},
		});

		const sortPair = (a: string, b: string) =>
			a < b ? ([a, b] as const) : ([b, a] as const);

		const [u1a, u2a] = sortPair(requester.id, candidateA.id);
		const [u1b, u2b] = sortPair(requester.id, candidateB.id);

		await introductionRepository.reserve({
			requestId: request.id,
			createdByAdminId: admin.id,
			user1Id: u1a,
			user2Id: u2a,
			aiIntro: "AI",
			editedIntro:
				"This is a long enough edited introduction message to satisfy the minimum character requirements for sending successfully.",
			promptVersion: 1,
		});
		const requestB = await requestRepository.create({
			requesterUserId: requester.id,
			originalMessages: [{ text: "request b", channel: "chat" }],
			structuredCriteria: {},
		});
		await introductionRepository.reserve({
			requestId: requestB.id,
			createdByAdminId: admin.id,
			user1Id: u1b,
			user2Id: u2b,
			aiIntro: "AI",
			editedIntro:
				"This is another long enough edited introduction message to satisfy the minimum character requirements.",
			promptVersion: 1,
		});

		const lookup =
			await introductionRepository.listIntroducedCandidatesForRequester({
				requesterUserId: requester.id,
			});

		expect(lookup).toHaveLength(2);
		const candidateIds = lookup.map((r) => r.candidateUserId).sort();
		expect(candidateIds).toEqual([candidateA.id, candidateB.id].sort());
	});

	it("resolves candidate when requester is in user2 position", async () => {
		const userRepository = createUserRepository({ db: db.db });
		const requestRepository = createIntroductionRequestRepositoryDrizzle({
			db: db.db,
		});
		const introductionRepository = createIntroductionRepositoryDrizzle({
			db: db.db,
		});

		const userA = await userRepository.create(createRandomUserInput());
		const userB = await userRepository.create(createRandomUserInput());
		const admin = await userRepository.create(createRandomUserInput());

		// Ensure the requester lands in the user2 position
		const user1Id = userA.id < userB.id ? userA.id : userB.id;
		const user2Id = userA.id < userB.id ? userB.id : userA.id;
		const requester = userA.id === user2Id ? userA : userB;
		const candidate = userA.id === user2Id ? userB : userA;
		expect(requester.id).toBe(user2Id);

		const request = await requestRepository.create({
			requesterUserId: requester.id,
			originalMessages: [{ text: "request", channel: "chat" }],
			structuredCriteria: {},
		});

		await introductionRepository.reserve({
			requestId: request.id,
			createdByAdminId: admin.id,
			user1Id,
			user2Id,
			aiIntro: "AI",
			editedIntro:
				"This is a long enough edited introduction message to satisfy the minimum character requirements for sending successfully.",
			promptVersion: 1,
		});

		const lookup =
			await introductionRepository.listIntroducedCandidatesForRequester({
				requesterUserId: requester.id,
				candidateUserIds: [candidate.id],
			});

		expect(lookup).toHaveLength(1);
		expect(lookup[0]?.candidateUserId).toBe(candidate.id);
	});

	it("patches only user1EmailId when user2EmailId is omitted", async () => {
		const userRepository = createUserRepository({ db: db.db });
		const requestRepository = createIntroductionRequestRepositoryDrizzle({
			db: db.db,
		});
		const introductionRepository = createIntroductionRepositoryDrizzle({
			db: db.db,
		});

		const requester = await userRepository.create(createRandomUserInput());
		const candidate = await userRepository.create(createRandomUserInput());
		const admin = await userRepository.create(createRandomUserInput());
		const request = await requestRepository.create({
			requesterUserId: requester.id,
			originalMessages: [{ text: "request", channel: "chat" }],
			structuredCriteria: {},
		});

		const reserve = await introductionRepository.reserve({
			requestId: request.id,
			createdByAdminId: admin.id,
			user1Id: requester.id < candidate.id ? requester.id : candidate.id,
			user2Id: requester.id < candidate.id ? candidate.id : requester.id,
			aiIntro: "AI",
			editedIntro:
				"This is a long enough edited introduction message to satisfy the minimum character requirements for sending successfully.",
			promptVersion: 1,
		});
		expect(reserve.outcome).toBe("created");
		if (reserve.outcome !== "created") {
			return;
		}

		await introductionRepository.updateEmailIds({
			introductionId: reserve.introduction.id,
			user1EmailId: "only-user1",
		});

		const stored = await introductionRepository.getByPair({
			user1Id: reserve.introduction.user1Id,
			user2Id: reserve.introduction.user2Id,
		});

		expect(stored?.user1EmailId).toBe("only-user1");
		expect(stored?.user2EmailId).toBeNull();
	});

	describe("error paths (broken schema)", () => {
		afterEach(async () => {
			await db.client
				.exec(
					'ALTER TABLE "Introduction" RENAME COLUMN "user1Id_broken" TO "user1Id"',
				)
				.catch(() => {});
		});

		it("throws DatabaseError on reserve when column is renamed", async () => {
			const logger = {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			};
			const introductionRepository = createIntroductionRepositoryDrizzle({
				db: db.db,
				logger,
			});

			await db.client.exec(
				'ALTER TABLE "Introduction" RENAME COLUMN "user1Id" TO "user1Id_broken"',
			);

			await expect(
				introductionRepository.reserve({
					requestId: asIntroductionRequestId(crypto.randomUUID()),
					createdByAdminId: asUserId(crypto.randomUUID()),
					user1Id: asUserId("00000000-0000-0000-0000-000000000001"),
					user2Id: asUserId("00000000-0000-0000-0000-000000000002"),
					aiIntro: "AI",
					editedIntro: "Edited",
					promptVersion: 1,
				}),
			).rejects.toMatchObject({ name: "DatabaseError" });

			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "introductions.repository.reserve_failed",
				}),
			);
		});

		it("throws DatabaseError on listIntroducedCandidatesForRequester when column is renamed", async () => {
			const logger = {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			};
			const introductionRepository = createIntroductionRepositoryDrizzle({
				db: db.db,
				logger,
			});

			await db.client.exec(
				'ALTER TABLE "Introduction" RENAME COLUMN "user1Id" TO "user1Id_broken"',
			);

			await expect(
				introductionRepository.listIntroducedCandidatesForRequester({
					requesterUserId: asUserId(crypto.randomUUID()),
				}),
			).rejects.toMatchObject({ name: "DatabaseError" });

			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "introductions.repository.list_introduced_candidates_failed",
				}),
			);
		});

		it("throws DatabaseError on updateEmailIds when column is renamed", async () => {
			const logger = {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			};
			const introductionRepository = createIntroductionRepositoryDrizzle({
				db: db.db,
				logger,
			});

			await db.client.exec(
				'ALTER TABLE "Introduction" RENAME COLUMN "user1EmailId" TO "user1EmailId_broken"',
			);

			try {
				await expect(
					introductionRepository.updateEmailIds({
						introductionId: asIntroductionId(crypto.randomUUID()),
						user1EmailId: "email-1",
					}),
				).rejects.toMatchObject({ name: "DatabaseError" });

				expect(logger.error).toHaveBeenCalledWith(
					expect.objectContaining({
						event: "introductions.repository.update_email_ids_failed",
					}),
				);
			} finally {
				await db.client.exec(
					'ALTER TABLE "Introduction" RENAME COLUMN "user1EmailId_broken" TO "user1EmailId"',
				);
			}
		});
	});

	it("maps external candidate emails to internal users", async () => {
		const userRepository = createUserRepository({ db: db.db });
		const candidateRepository = createIntroductionCandidateRepositoryDrizzle({
			db: db.db,
		});
		const user = await userRepository.create(createRandomUserInput());

		const matches = await candidateRepository.listByEmails({
			emails: [user.email],
		});

		expect(matches).toHaveLength(1);
		expect(matches[0]?.id).toBe(user.id);
	});

	describe("createdByAdminId mapping", () => {
		it("maps createdByAdminId to branded UserId when set", async () => {
			const userRepository = createUserRepository({ db: db.db });
			const requestRepository = createIntroductionRequestRepositoryDrizzle({
				db: db.db,
			});
			const introductionRepository = createIntroductionRepositoryDrizzle({
				db: db.db,
			});

			const requester = await userRepository.create(createRandomUserInput());
			const candidate = await userRepository.create(createRandomUserInput());
			const admin = await userRepository.create(createRandomUserInput());
			const request = await requestRepository.create({
				requesterUserId: requester.id,
				originalMessages: [{ text: "request", channel: "chat" }],
				structuredCriteria: {},
			});

			const user1Id = requester.id < candidate.id ? requester.id : candidate.id;
			const user2Id = requester.id < candidate.id ? candidate.id : requester.id;

			await introductionRepository.reserve({
				requestId: request.id,
				createdByAdminId: admin.id,
				user1Id,
				user2Id,
				aiIntro: "AI intro",
				editedIntro:
					"This is a long enough edited introduction message to satisfy the minimum character requirements for sending successfully.",
				promptVersion: 1,
			});

			const stored = await introductionRepository.getByPair({
				user1Id,
				user2Id,
			});

			expect(stored).not.toBeNull();
			expect(stored?.createdByAdminId).toBe(admin.id);
		});

		it("maps createdByAdminId to undefined when null in database", async () => {
			const userRepository = createUserRepository({ db: db.db });
			const requestRepository = createIntroductionRequestRepositoryDrizzle({
				db: db.db,
			});
			const introductionRepository = createIntroductionRepositoryDrizzle({
				db: db.db,
			});

			const requester = await userRepository.create(createRandomUserInput());
			const candidate = await userRepository.create(createRandomUserInput());
			const request = await requestRepository.create({
				requesterUserId: requester.id,
				originalMessages: [{ text: "request", channel: "chat" }],
				structuredCriteria: {},
			});

			const user1Id = requester.id < candidate.id ? requester.id : candidate.id;
			const user2Id = requester.id < candidate.id ? candidate.id : requester.id;

			// Insert directly with null createdByAdminId (bypassing reserve which requires it)
			await db.db.insert(introductionTable).values({
				requestId: request.id,
				createdByAdminId: null,
				user1Id,
				user2Id,
				aiIntro: "AI intro",
				editedIntro:
					"This is a long enough edited introduction message to satisfy the minimum character requirements for sending successfully.",
				promptVersion: 1,
			});

			const stored = await introductionRepository.getByPair({
				user1Id,
				user2Id,
			});

			expect(stored).not.toBeNull();
			expect(stored?.createdByAdminId).toBeUndefined();
		});

		it("sets createdByAdminId to undefined after admin user is deleted", async () => {
			const userRepository = createUserRepository({ db: db.db });
			const requestRepository = createIntroductionRequestRepositoryDrizzle({
				db: db.db,
			});
			const introductionRepository = createIntroductionRepositoryDrizzle({
				db: db.db,
			});

			const requester = await userRepository.create(createRandomUserInput());
			const candidate = await userRepository.create(createRandomUserInput());
			const admin = await userRepository.create(createRandomUserInput());
			const request = await requestRepository.create({
				requesterUserId: requester.id,
				originalMessages: [{ text: "request", channel: "chat" }],
				structuredCriteria: {},
			});

			const user1Id = requester.id < candidate.id ? requester.id : candidate.id;
			const user2Id = requester.id < candidate.id ? candidate.id : requester.id;

			await introductionRepository.reserve({
				requestId: request.id,
				createdByAdminId: admin.id,
				user1Id,
				user2Id,
				aiIntro: "AI intro",
				editedIntro:
					"This is a long enough edited introduction message to satisfy the minimum character requirements for sending successfully.",
				promptVersion: 1,
			});

			// Verify admin is set before deletion
			const beforeDelete = await introductionRepository.getByPair({
				user1Id,
				user2Id,
			});
			expect(beforeDelete?.createdByAdminId).toBe(admin.id);

			// Delete the admin user (FK onDelete: "set null")
			await userRepository.delete(admin.id);

			// Introduction row is preserved but createdByAdminId is now null
			const afterDelete = await introductionRepository.getByPair({
				user1Id,
				user2Id,
			});
			expect(afterDelete).not.toBeNull();
			expect(afterDelete?.createdByAdminId).toBeUndefined();
		});
	});

	describe("cascade deletes on user deletion", () => {
		it("removes IntroductionRequest rows when requester is deleted", async () => {
			const userRepository = createUserRepository({ db: db.db });
			const requestRepository = createIntroductionRequestRepositoryDrizzle({
				db: db.db,
			});

			const requester = await userRepository.create(createRandomUserInput());
			await requestRepository.create({
				requesterUserId: requester.id,
				originalMessages: [{ text: "request", channel: "chat" }],
				structuredCriteria: { industry: "fintech" },
			});

			const beforeDelete = await db.db
				.select()
				.from(introductionRequestTable)
				.where(eq(introductionRequestTable.requesterUserId, requester.id));
			expect(beforeDelete).toHaveLength(1);

			await userRepository.delete(requester.id);

			const afterDelete = await db.db
				.select()
				.from(introductionRequestTable)
				.where(eq(introductionRequestTable.requesterUserId, requester.id));
			expect(afterDelete).toHaveLength(0);
		});

		it("preserves unrelated IntroductionRequest rows", async () => {
			const userRepository = createUserRepository({ db: db.db });
			const requestRepository = createIntroductionRequestRepositoryDrizzle({
				db: db.db,
			});

			const deletedUser = await userRepository.create(createRandomUserInput());
			const keptUser = await userRepository.create(createRandomUserInput());

			await requestRepository.create({
				requesterUserId: deletedUser.id,
				originalMessages: [{ text: "deleted user request", channel: "chat" }],
				structuredCriteria: {},
			});
			await requestRepository.create({
				requesterUserId: keptUser.id,
				originalMessages: [{ text: "kept user request", channel: "chat" }],
				structuredCriteria: {},
			});

			await userRepository.delete(deletedUser.id);

			const remaining = await db.db
				.select()
				.from(introductionRequestTable)
				.where(eq(introductionRequestTable.requesterUserId, keptUser.id));
			expect(remaining).toHaveLength(1);
		});

		it("removes Introduction rows when a participant user is deleted", async () => {
			const userRepository = createUserRepository({ db: db.db });
			const requestRepository = createIntroductionRequestRepositoryDrizzle({
				db: db.db,
			});
			const introductionRepository = createIntroductionRepositoryDrizzle({
				db: db.db,
			});

			const requester = await userRepository.create(createRandomUserInput());
			const candidate = await userRepository.create(createRandomUserInput());
			const admin = await userRepository.create(createRandomUserInput());

			const request = await requestRepository.create({
				requesterUserId: requester.id,
				originalMessages: [{ text: "request", channel: "chat" }],
				structuredCriteria: {},
			});

			const user1Id = requester.id < candidate.id ? requester.id : candidate.id;
			const user2Id = requester.id < candidate.id ? candidate.id : requester.id;

			await introductionRepository.reserve({
				requestId: request.id,
				createdByAdminId: admin.id,
				user1Id,
				user2Id,
				aiIntro: "AI intro",
				editedIntro:
					"This is a long enough edited introduction message to satisfy the minimum character requirements for sending successfully.",
				promptVersion: 1,
			});

			const beforeDelete = await db.db
				.select()
				.from(introductionTable)
				.where(eq(introductionTable.requestId, request.id));
			expect(beforeDelete).toHaveLength(1);

			await userRepository.delete(candidate.id);

			const afterDelete = await db.db
				.select()
				.from(introductionTable)
				.where(eq(introductionTable.requestId, request.id));
			expect(afterDelete).toHaveLength(0);
		});

		it("removes Introduction via cascaded IntroductionRequest deletion", async () => {
			const userRepository = createUserRepository({ db: db.db });
			const requestRepository = createIntroductionRequestRepositoryDrizzle({
				db: db.db,
			});
			const introductionRepository = createIntroductionRepositoryDrizzle({
				db: db.db,
			});

			const requester = await userRepository.create(createRandomUserInput());
			const candidate = await userRepository.create(createRandomUserInput());
			const admin = await userRepository.create(createRandomUserInput());

			const request = await requestRepository.create({
				requesterUserId: requester.id,
				originalMessages: [{ text: "request", channel: "chat" }],
				structuredCriteria: {},
			});

			const user1Id = requester.id < candidate.id ? requester.id : candidate.id;
			const user2Id = requester.id < candidate.id ? candidate.id : requester.id;

			await introductionRepository.reserve({
				requestId: request.id,
				createdByAdminId: admin.id,
				user1Id,
				user2Id,
				aiIntro: "AI intro",
				editedIntro:
					"This is a long enough edited introduction message to satisfy the minimum character requirements for sending successfully.",
				promptVersion: 1,
			});

			// Deleting the requester cascades to IntroductionRequest,
			// which in turn cascades to Introduction
			await userRepository.delete(requester.id);

			const remainingRequests = await db.db
				.select()
				.from(introductionRequestTable);
			const remainingIntros = await db.db.select().from(introductionTable);

			expect(remainingRequests).toHaveLength(0);
			expect(remainingIntros).toHaveLength(0);
		});
	});
});
