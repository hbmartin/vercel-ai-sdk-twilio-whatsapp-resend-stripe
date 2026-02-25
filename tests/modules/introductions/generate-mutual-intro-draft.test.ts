import { describe, expect, it, vi } from "vitest";
import type { IntroductionCandidateRepository } from "@/modules/introductions/application/ports/introduction-candidate-repository";
import type { IntroductionRequestRepository } from "@/modules/introductions/application/ports/introduction-request-repository";
import type { MutualIntroDraftGenerator } from "@/modules/introductions/application/ports/mutual-intro-draft-generator";
import {
	createGenerateMutualIntroDraft,
	type GenerateMutualIntroDraftDependencies,
} from "@/modules/introductions/application/use-cases/generate-mutual-intro-draft";
import {
	asIntroductionRequestId,
	IntroductionCandidateNotFoundError,
	IntroductionRequestNotFoundError,
} from "@/modules/introductions/domain";
import { asUserId } from "@/modules/kernel/domain";
import { parseUserRecord } from "@/modules/users/domain";

const requestId = asIntroductionRequestId("request-1");
const requesterUserId = asUserId("00000000-0000-0000-0000-000000000001");
const candidateUserId = asUserId("00000000-0000-0000-0000-000000000002");

const defaultOnboardingProfile = {
	profile: { role: "engineer" },
	metadata: { completedAt: "2026-01-01T00:00:00.000Z", version: 1 },
};

function buildUser(params: {
	id: string;
	name: string;
	email: string;
	phone: string;
	onboardingProfile?: Record<string, unknown> | null;
	onboardingSummary?: string | null;
}) {
	return parseUserRecord({
		id: params.id,
		name: params.name,
		email: params.email,
		phone: params.phone,
		kind: "internal",
		status: "active",
		onboardingProfile: params.onboardingProfile ?? null,
		onboardingSummary: params.onboardingSummary ?? null,
	});
}

const requester = buildUser({
	id: "00000000-0000-0000-0000-000000000001",
	name: "Requester",
	email: "requester@example.com",
	phone: "+13105550001",
	onboardingProfile: defaultOnboardingProfile,
	onboardingSummary: "Experienced engineer",
});

const candidate = buildUser({
	id: "00000000-0000-0000-0000-000000000002",
	name: "Candidate",
	email: "candidate@example.com",
	phone: "+13105550002",
	onboardingProfile: {
		profile: { role: "designer" },
		metadata: { completedAt: "2026-01-01T00:00:00.000Z", version: 1 },
	},
	onboardingSummary: "Creative designer",
});

function buildDependencies(
	overrides: Partial<GenerateMutualIntroDraftDependencies> = {},
): GenerateMutualIntroDraftDependencies {
	return {
		introductionRequestRepository: {
			create: vi.fn(),
			countOpenRequestsByRequester: vi.fn(),
			list: vi.fn(),
			getDetail: vi.fn().mockResolvedValue({
				request: {
					id: requestId,
					requesterUserId,
					originalMessages: [
						{ text: "I need an intro to a designer", channel: "chat" },
					],
					structuredCriteria: { role: "designer" },
					notes: null,
					createdAt: new Date("2026-01-01T00:00:00.000Z"),
					updatedAt: new Date("2026-01-01T00:00:00.000Z"),
				},
				requester,
				introsMade: 0,
			}),
		} satisfies IntroductionRequestRepository,
		introductionCandidateRepository: {
			searchInternalByName: vi.fn(),
			listByEmails: vi.fn(),
			getById: vi.fn().mockResolvedValue(candidate),
		} satisfies IntroductionCandidateRepository,
		mutualIntroDraftGenerator: {
			generateDraft: vi.fn().mockResolvedValue("AI generated draft"),
		} satisfies MutualIntroDraftGenerator,
		agentName: "TestAgent",
		resolveExternalAttributes: vi.fn().mockResolvedValue(undefined),
		...overrides,
	};
}

describe("createGenerateMutualIntroDraft", () => {
	it("returns composed full body with greeting, AI content, and sign-off", async () => {
		const deps = buildDependencies();
		const generate = createGenerateMutualIntroDraft(deps);

		const result = await generate({ requestId, candidateUserId });

		expect(result.aiIntro).toContain("Hi Requester and Candidate,");
		expect(result.aiIntro).toContain("AI generated draft");
		expect(result.aiIntro).toContain(
			"I'll let you two take it from here. Let me know how it goes or if there's anything I can do to be helpful.",
		);
		expect(result.aiIntro).toContain("\u2014 TestAgent");
		expect(result.requester).toEqual(requester);
		expect(result.candidate).toEqual(candidate);
		expect(result.requesterExternalAttributes).toBeUndefined();
		expect(result.candidateExternalAttributes).toBeUndefined();
	});

	it("passes requester and candidate names to the draft generator", async () => {
		const deps = buildDependencies();
		const generate = createGenerateMutualIntroDraft(deps);

		await generate({ requestId, candidateUserId });

		expect(deps.mutualIntroDraftGenerator.generateDraft).toHaveBeenCalledWith(
			expect.objectContaining({
				requesterName: "Requester",
				candidateName: "Candidate",
			}),
		);
	});

	it("passes profile context to the draft generator", async () => {
		const deps = buildDependencies();
		const generate = createGenerateMutualIntroDraft(deps);

		await generate({ requestId, candidateUserId });

		expect(deps.mutualIntroDraftGenerator.generateDraft).toHaveBeenCalledWith(
			expect.objectContaining({
				requestMessage: "I need an intro to a designer",
				structuredCriteria: { role: "designer" },
				requesterProfile: expect.objectContaining({
					name: "Requester",
					email: requester.email,
				}),
				candidateProfile: expect.objectContaining({
					name: "Candidate",
					email: candidate.email,
				}),
			}),
		);
	});

	it("includes external attributes in the result when available", async () => {
		const resolveExternalAttributes = vi
			.fn()
			.mockResolvedValueOnce({ company: "Acme" })
			.mockResolvedValueOnce({ company: "Beta" });
		const deps = buildDependencies({ resolveExternalAttributes });
		const generate = createGenerateMutualIntroDraft(deps);

		const result = await generate({ requestId, candidateUserId });

		expect(result.requesterExternalAttributes).toEqual({ company: "Acme" });
		expect(result.candidateExternalAttributes).toEqual({ company: "Beta" });
	});

	it("passes external attributes into profile context for draft generation", async () => {
		const resolveExternalAttributes = vi
			.fn()
			.mockResolvedValueOnce({ company: "Acme" })
			.mockResolvedValueOnce({ company: "Beta" });
		const deps = buildDependencies({ resolveExternalAttributes });
		const generate = createGenerateMutualIntroDraft(deps);

		await generate({ requestId, candidateUserId });

		expect(deps.mutualIntroDraftGenerator.generateDraft).toHaveBeenCalledWith(
			expect.objectContaining({
				requesterProfile: expect.objectContaining({
					externalAttributes: { company: "Acme" },
				}),
				candidateProfile: expect.objectContaining({
					externalAttributes: { company: "Beta" },
				}),
			}),
		);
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
		const generate = createGenerateMutualIntroDraft(deps);

		await expect(
			generate({ requestId, candidateUserId }),
		).rejects.toBeInstanceOf(IntroductionRequestNotFoundError);
	});

	it("throws IntroductionCandidateNotFoundError when candidate does not exist", async () => {
		const deps = buildDependencies({
			introductionCandidateRepository: {
				searchInternalByName: vi.fn(),
				listByEmails: vi.fn(),
				getById: vi.fn().mockResolvedValue(null),
			},
		});
		const generate = createGenerateMutualIntroDraft(deps);

		await expect(
			generate({ requestId, candidateUserId }),
		).rejects.toBeInstanceOf(IntroductionCandidateNotFoundError);
	});

	it("concatenates multiple original messages for the request message", async () => {
		const deps = buildDependencies({
			introductionRequestRepository: {
				create: vi.fn(),
				countOpenRequestsByRequester: vi.fn(),
				list: vi.fn(),
				getDetail: vi.fn().mockResolvedValue({
					request: {
						id: requestId,
						requesterUserId,
						originalMessages: [
							{ text: "First message", channel: "chat" },
							{ text: "Second message", channel: "chat" },
						],
						structuredCriteria: {},
						notes: null,
						createdAt: new Date("2026-01-01T00:00:00.000Z"),
						updatedAt: new Date("2026-01-01T00:00:00.000Z"),
					},
					requester,
					introsMade: 0,
				}),
			},
		});
		const generate = createGenerateMutualIntroDraft(deps);

		await generate({ requestId, candidateUserId });

		expect(deps.mutualIntroDraftGenerator.generateDraft).toHaveBeenCalledWith(
			expect.objectContaining({
				requestMessage: "First message\n\nSecond message",
			}),
		);
	});
});
