import { describe, expect, it, vi } from "vitest";
import type { IntroductionRepository } from "@/modules/introductions/application/ports/introduction-repository";
import type { IntroductionRequestRepository } from "@/modules/introductions/application/ports/introduction-request-repository";
import {
	createGetIntroductionRequestDetail,
	type GetIntroductionRequestDetailDependencies,
} from "@/modules/introductions/application/use-cases/get-introduction-request-detail";
import {
	asIntroductionRequestId,
	IntroductionRequestNotFoundError,
} from "@/modules/introductions/domain";
import { asUserId } from "@/modules/kernel/domain";
import { parseUserRecord } from "@/modules/users/domain";

const requestId = asIntroductionRequestId("request-1");
const requesterUserId = asUserId("00000000-0000-0000-0000-000000000001");

const requester = parseUserRecord({
	id: "00000000-0000-0000-0000-000000000001",
	name: "Requester",
	email: "requester@example.com",
	phone: "+13105550001",
	kind: "internal",
	status: "active",
});

const requestRecord = {
	id: requestId,
	requesterUserId,
	originalMessages: [{ text: "looking for intro", channel: "chat" }],
	structuredCriteria: { industry: "fintech" },
	notes: "some notes",
	createdAt: new Date("2026-01-01T00:00:00.000Z"),
	updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};

function buildDependencies(
	overrides: Partial<GetIntroductionRequestDetailDependencies> = {},
): GetIntroductionRequestDetailDependencies {
	return {
		introductionRequestRepository: {
			create: vi.fn(),
			countOpenRequestsByRequester: vi.fn(),
			list: vi.fn(),
			getDetail: vi.fn().mockResolvedValue({
				request: requestRecord,
				requester,
				introsMade: 2,
			}),
		} satisfies IntroductionRequestRepository,
		introductionRepository: {
			reserve: vi.fn(),
			getByPair: vi.fn(),
			updateEmailIds: vi.fn(),
			listIntroducedCandidatesForRequester: vi.fn().mockResolvedValue([]),
		} satisfies IntroductionRepository,
		resolveExternalAttributes: vi.fn().mockResolvedValue(undefined),
		...overrides,
	};
}

describe("createGetIntroductionRequestDetail", () => {
	it("returns request detail with introduced candidates", async () => {
		const candidateUserId = asUserId("00000000-0000-0000-0000-000000000002");
		const introducedAt = new Date("2026-01-10T00:00:00.000Z");
		const deps = buildDependencies({
			introductionRepository: {
				reserve: vi.fn(),
				getByPair: vi.fn(),
				updateEmailIds: vi.fn(),
				listIntroducedCandidatesForRequester: vi
					.fn()
					.mockResolvedValue([{ candidateUserId, introducedAt }]),
			},
		});
		const getDetail = createGetIntroductionRequestDetail(deps);

		const result = await getDetail({ requestId });

		expect(result.requestId).toBe(requestId);
		expect(result.requester).toEqual(requester);
		expect(result.originalMessages).toEqual(requestRecord.originalMessages);
		expect(result.structuredCriteria).toEqual(requestRecord.structuredCriteria);
		expect(result.notes).toBe("some notes");
		expect(result.createdAt).toEqual(requestRecord.createdAt);
		expect(result.introsMade).toBe(2);
		expect(result.introducedCandidates).toEqual([
			{ candidateUserId, introducedAt },
		]);
	});

	it("returns empty introduced candidates when none exist", async () => {
		const deps = buildDependencies();
		const getDetail = createGetIntroductionRequestDetail(deps);

		const result = await getDetail({ requestId });

		expect(result.introducedCandidates).toEqual([]);
	});

	it("throws IntroductionRequestNotFoundError when request does not exist", async () => {
		const deps = buildDependencies({
			introductionRequestRepository: {
				create: vi.fn(),
				countOpenRequestsByRequester: vi.fn(),
				list: vi.fn(),
				getDetail: vi.fn().mockResolvedValue(null),
			},
		});
		const getDetail = createGetIntroductionRequestDetail(deps);

		await expect(getDetail({ requestId })).rejects.toBeInstanceOf(
			IntroductionRequestNotFoundError,
		);
	});

	it("passes requesterUserId from the request to list introduced candidates", async () => {
		const deps = buildDependencies();
		const getDetail = createGetIntroductionRequestDetail(deps);

		await getDetail({ requestId });

		expect(
			deps.introductionRepository.listIntroducedCandidatesForRequester,
		).toHaveBeenCalledWith({ requesterUserId });
	});

	it("resolves external attributes for the requester", async () => {
		const resolveExternalAttributes = vi
			.fn()
			.mockResolvedValue({ company: "Acme" });
		const deps = buildDependencies({ resolveExternalAttributes });
		const getDetail = createGetIntroductionRequestDetail(deps);

		const result = await getDetail({ requestId });

		expect(resolveExternalAttributes).toHaveBeenCalledWith(requester);
		expect(result.requesterExternalAttributes).toEqual({ company: "Acme" });
	});

	it("returns undefined external attributes when resolver returns undefined", async () => {
		const deps = buildDependencies();
		const getDetail = createGetIntroductionRequestDetail(deps);

		const result = await getDetail({ requestId });

		expect(result.requesterExternalAttributes).toBeUndefined();
	});
});
