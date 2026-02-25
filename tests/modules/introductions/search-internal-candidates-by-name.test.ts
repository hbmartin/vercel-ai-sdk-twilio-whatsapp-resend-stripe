import { describe, expect, it, vi } from "vitest";
import type { IntroductionCandidateRepository } from "@/modules/introductions/application/ports/introduction-candidate-repository";
import type { IntroductionRepository } from "@/modules/introductions/application/ports/introduction-repository";
import { createSearchInternalCandidatesByName } from "@/modules/introductions/application/use-cases/search-internal-candidates-by-name";
import { asUserId } from "@/modules/kernel/domain";
import { parseUserRecord } from "@/modules/users/domain";

const requesterUserId = asUserId("00000000-0000-0000-0000-000000000001");

function buildUser(params: {
	id: string;
	name: string;
	email: string;
	phone: string;
}) {
	return parseUserRecord({
		id: params.id,
		name: params.name,
		email: params.email,
		phone: params.phone,
		kind: "internal",
		status: "active",
	});
}

const candidateA = buildUser({
	id: "00000000-0000-0000-0000-000000000002",
	name: "Alice",
	email: "alice@example.com",
	phone: "+13105550002",
});

const candidateB = buildUser({
	id: "00000000-0000-0000-0000-000000000003",
	name: "Bob",
	email: "bob@example.com",
	phone: "+13105550003",
});

function buildCandidateRepository(
	overrides: Partial<IntroductionCandidateRepository> = {},
): IntroductionCandidateRepository {
	return {
		searchInternalByName: vi.fn().mockResolvedValue([]),
		listByEmails: vi.fn(),
		getById: vi.fn(),
		...overrides,
	};
}

function buildIntroductionRepository(
	overrides: Partial<IntroductionRepository> = {},
): IntroductionRepository {
	return {
		reserve: vi.fn(),
		getByPair: vi.fn(),
		updateEmailIds: vi.fn(),
		listIntroducedCandidatesForRequester: vi.fn().mockResolvedValue([]),
		...overrides,
	};
}

describe("createSearchInternalCandidatesByName", () => {
	it("returns empty when no candidates match", async () => {
		const search = createSearchInternalCandidatesByName({
			introductionCandidateRepository: buildCandidateRepository(),
			introductionRepository: buildIntroductionRepository(),
		});

		const result = await search({ requesterUserId, query: "nobody" });

		expect(result).toEqual([]);
	});

	it("returns candidates with null introducedAt when not yet introduced", async () => {
		const search = createSearchInternalCandidatesByName({
			introductionCandidateRepository: buildCandidateRepository({
				searchInternalByName: vi
					.fn()
					.mockResolvedValue([candidateA, candidateB]),
			}),
			introductionRepository: buildIntroductionRepository(),
		});

		const result = await search({ requesterUserId, query: "a" });

		expect(result).toEqual([
			{ user: candidateA, introducedAt: null },
			{ user: candidateB, introducedAt: null },
		]);
	});

	it("includes introducedAt date for previously introduced candidates", async () => {
		const introducedAt = new Date("2026-01-15T00:00:00.000Z");
		const search = createSearchInternalCandidatesByName({
			introductionCandidateRepository: buildCandidateRepository({
				searchInternalByName: vi
					.fn()
					.mockResolvedValue([candidateA, candidateB]),
			}),
			introductionRepository: buildIntroductionRepository({
				listIntroducedCandidatesForRequester: vi
					.fn()
					.mockResolvedValue([
						{ candidateUserId: candidateA.id, introducedAt },
					]),
			}),
		});

		const result = await search({ requesterUserId, query: "a" });

		expect(result).toEqual([
			{ user: candidateA, introducedAt },
			{ user: candidateB, introducedAt: null },
		]);
	});

	it("passes query, limit, and excludeUserId to repository", async () => {
		const candidateRepo = buildCandidateRepository();
		const search = createSearchInternalCandidatesByName({
			introductionCandidateRepository: candidateRepo,
			introductionRepository: buildIntroductionRepository(),
		});

		await search({ requesterUserId, query: "alice", limit: 10 });

		expect(candidateRepo.searchInternalByName).toHaveBeenCalledWith({
			query: "alice",
			limit: 10,
			excludeUserId: requesterUserId,
		});
	});

	it("defaults limit to 20 when not provided", async () => {
		const candidateRepo = buildCandidateRepository();
		const search = createSearchInternalCandidatesByName({
			introductionCandidateRepository: candidateRepo,
			introductionRepository: buildIntroductionRepository(),
		});

		await search({ requesterUserId, query: "alice" });

		expect(candidateRepo.searchInternalByName).toHaveBeenCalledWith({
			query: "alice",
			limit: 20,
			excludeUserId: requesterUserId,
		});
	});

	it("does not query introduced candidates when search returns empty", async () => {
		const introRepo = buildIntroductionRepository();
		const search = createSearchInternalCandidatesByName({
			introductionCandidateRepository: buildCandidateRepository(),
			introductionRepository: introRepo,
		});

		await search({ requesterUserId, query: "nobody" });

		expect(
			introRepo.listIntroducedCandidatesForRequester,
		).not.toHaveBeenCalled();
	});

	it("passes candidate IDs to the introduced candidates query", async () => {
		const introRepo = buildIntroductionRepository();
		const search = createSearchInternalCandidatesByName({
			introductionCandidateRepository: buildCandidateRepository({
				searchInternalByName: vi
					.fn()
					.mockResolvedValue([candidateA, candidateB]),
			}),
			introductionRepository: introRepo,
		});

		await search({ requesterUserId, query: "a" });

		expect(introRepo.listIntroducedCandidatesForRequester).toHaveBeenCalledWith(
			{
				requesterUserId,
				candidateUserIds: [candidateA.id, candidateB.id],
			},
		);
	});
});
