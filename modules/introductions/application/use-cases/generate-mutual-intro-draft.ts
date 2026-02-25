import type { UserId } from "@/modules/kernel/domain";
import type { User } from "@/modules/users";
import {
	IntroductionCandidateNotFoundError,
	type IntroductionRequestId,
	IntroductionRequestNotFoundError,
} from "../../domain";
import type { IntroductionCandidateRepository } from "../ports/introduction-candidate-repository";
import type { IntroductionRequestRepository } from "../ports/introduction-request-repository";
import type { MutualIntroDraftGenerator } from "../ports/mutual-intro-draft-generator";

export interface GenerateMutualIntroDraftDependencies {
	introductionRequestRepository: IntroductionRequestRepository;
	introductionCandidateRepository: IntroductionCandidateRepository;
	mutualIntroDraftGenerator: MutualIntroDraftGenerator;
	agentName: string;
	resolveExternalAttributes: (
		user: User,
	) => Promise<Record<string, string> | undefined>;
}

export interface GenerateMutualIntroDraftParams {
	requestId: IntroductionRequestId;
	candidateUserId: UserId;
}

export interface GenerateMutualIntroDraftResult {
	aiIntro: string;
	requester: User;
	candidate: User;
	requesterExternalAttributes: Record<string, string> | undefined;
	candidateExternalAttributes: Record<string, string> | undefined;
}

function buildProfileContext(params: {
	user: User;
	externalAttributes: Record<string, string> | undefined;
}): Record<string, unknown> {
	return {
		name: params.user.name,
		email: params.user.email,
		kind: params.user.kind,
		status: params.user.status,
		onboardingSummary: params.user.onboardingSummary ?? "",
		onboardingProfile: params.user.onboardingProfile?.profile ?? {},
		externalAttributes: params.externalAttributes ?? {},
	};
}

function getRawMessage(messages: ReadonlyArray<{ text: string }>): string {
	return messages.map((message) => message.text).join("\n\n");
}

function composeFullBody(params: {
	requesterName: string;
	candidateName: string;
	aiContent: string;
	agentName: string;
}): string {
	return `Hi ${params.requesterName} and ${params.candidateName},

${params.aiContent}

I'll let you two take it from here. Let me know how it goes or if there's anything I can do to be helpful.

\u2014 ${params.agentName}`;
}

export function createGenerateMutualIntroDraft(
	dependencies: GenerateMutualIntroDraftDependencies,
): (
	params: GenerateMutualIntroDraftParams,
) => Promise<GenerateMutualIntroDraftResult> {
	return async function generateMutualIntroDraft(
		params: GenerateMutualIntroDraftParams,
	): Promise<GenerateMutualIntroDraftResult> {
		const detail = await dependencies.introductionRequestRepository.getDetail({
			requestId: params.requestId,
		});
		if (!detail) {
			throw new IntroductionRequestNotFoundError();
		}

		const candidate =
			await dependencies.introductionCandidateRepository.getById({
				userId: params.candidateUserId,
			});
		if (!candidate) {
			throw new IntroductionCandidateNotFoundError();
		}

		const requesterExternalAttributes =
			await dependencies.resolveExternalAttributes(detail.requester);
		const candidateExternalAttributes =
			await dependencies.resolveExternalAttributes(candidate);
		const aiContent =
			await dependencies.mutualIntroDraftGenerator.generateDraft({
				requestMessage: getRawMessage(detail.request.originalMessages),
				structuredCriteria: detail.request.structuredCriteria,
				requesterName: detail.requester.name,
				candidateName: candidate.name,
				requesterProfile: buildProfileContext({
					user: detail.requester,
					externalAttributes: requesterExternalAttributes,
				}),
				candidateProfile: buildProfileContext({
					user: candidate,
					externalAttributes: candidateExternalAttributes,
				}),
			});

		const aiIntro = composeFullBody({
			requesterName: detail.requester.name,
			candidateName: candidate.name,
			aiContent,
			agentName: dependencies.agentName,
		});

		return {
			aiIntro,
			requester: detail.requester,
			candidate,
			requesterExternalAttributes,
			candidateExternalAttributes,
		};
	};
}
