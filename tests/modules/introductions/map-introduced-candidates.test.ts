import { describe, expect, it, vi } from "vitest";
import type { IntroductionRepository } from "@/modules/introductions/application/ports/introduction-repository";
import {
	buildIntroducedAtMapForCandidates,
	mapCandidatesWithIntroducedDate,
} from "@/modules/introductions/application/use-cases/map-introduced-candidates";
import { asUserId } from "@/modules/kernel/domain";

const requesterUserId = asUserId("00000000-0000-0000-0000-000000000001");
const candidateAId = asUserId("00000000-0000-0000-0000-000000000002");
const candidateBId = asUserId("00000000-0000-0000-0000-000000000003");

describe("buildIntroducedAtMapForCandidates", () => {
	it("returns a map keyed by candidate userId", async () => {
		const introducedAt = new Date("2026-01-15T00:00:00.000Z");
		const introductionRepository: IntroductionRepository = {
			reserve: vi.fn(),
			getByPair: vi.fn(),
			updateEmailIds: vi.fn(),
			listIntroducedCandidatesForRequester: vi
				.fn()
				.mockResolvedValue([{ candidateUserId: candidateAId, introducedAt }]),
		};

		const map = await buildIntroducedAtMapForCandidates({
			introductionRepository,
			requesterUserId,
			candidates: [{ id: candidateAId }, { id: candidateBId }],
		});

		expect(map.get(candidateAId)).toEqual(introducedAt);
		expect(map.get(candidateBId)).toBeUndefined();
	});

	it("returns an empty map when no candidates have been introduced", async () => {
		const introductionRepository: IntroductionRepository = {
			reserve: vi.fn(),
			getByPair: vi.fn(),
			updateEmailIds: vi.fn(),
			listIntroducedCandidatesForRequester: vi.fn().mockResolvedValue([]),
		};

		const map = await buildIntroducedAtMapForCandidates({
			introductionRepository,
			requesterUserId,
			candidates: [{ id: candidateAId }],
		});

		expect(map.size).toBe(0);
	});

	it("passes candidate user IDs to the repository", async () => {
		const listFn = vi.fn().mockResolvedValue([]);
		const introductionRepository: IntroductionRepository = {
			reserve: vi.fn(),
			getByPair: vi.fn(),
			updateEmailIds: vi.fn(),
			listIntroducedCandidatesForRequester: listFn,
		};

		await buildIntroducedAtMapForCandidates({
			introductionRepository,
			requesterUserId,
			candidates: [{ id: candidateAId }, { id: candidateBId }],
		});

		expect(listFn).toHaveBeenCalledWith({
			requesterUserId,
			candidateUserIds: [candidateAId, candidateBId],
		});
	});
});

describe("mapCandidatesWithIntroducedDate", () => {
	it("maps candidates with their introduced dates", () => {
		const introducedAt = new Date("2026-01-15T00:00:00.000Z");
		const introducedAtMap = new Map([[candidateAId, introducedAt]]);

		const result = mapCandidatesWithIntroducedDate({
			candidates: [{ id: candidateAId }, { id: candidateBId }],
			introducedAtMap,
		});

		expect(result).toEqual([
			{ user: { id: candidateAId }, introducedAt },
			{ user: { id: candidateBId }, introducedAt: null },
		]);
	});

	it("returns null for all candidates when map is empty", () => {
		const result = mapCandidatesWithIntroducedDate({
			candidates: [{ id: candidateAId }],
			introducedAtMap: new Map(),
		});

		expect(result).toEqual([
			{ user: { id: candidateAId }, introducedAt: null },
		]);
	});

	it("returns empty array for empty candidates list", () => {
		const result = mapCandidatesWithIntroducedDate({
			candidates: [],
			introducedAtMap: new Map(),
		});

		expect(result).toEqual([]);
	});

	it("preserves additional properties on candidate objects", () => {
		const candidateWithExtra = { id: candidateAId, name: "Alice" };
		const introducedAt = new Date("2026-01-15T00:00:00.000Z");

		const result = mapCandidatesWithIntroducedDate({
			candidates: [candidateWithExtra],
			introducedAtMap: new Map([[candidateAId, introducedAt]]),
		});

		expect(result[0]?.user).toEqual({ id: candidateAId, name: "Alice" });
		expect(result[0]?.introducedAt).toEqual(introducedAt);
	});
});
