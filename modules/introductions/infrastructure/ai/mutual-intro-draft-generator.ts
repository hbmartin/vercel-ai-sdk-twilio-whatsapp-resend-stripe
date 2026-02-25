import type { LanguageModelV3 } from "@ai-sdk/provider";
import { generateText } from "ai";
import { hostSystemPrompt } from "@/modules/ai";
import type { Logger } from "@/modules/kernel/observability";
import type {
	MutualIntroDraftContext,
	MutualIntroDraftGenerator,
} from "../../application/ports/mutual-intro-draft-generator";

const INTRO_DRAFT_TIMEOUT_MS = 30_000;
const INTRO_DRAFT_MAX_RETRIES = 2;
const INTRO_DRAFT_FALLBACK =
	"I'm introducing you both based on strong overlap in your goals and experience. You should have a lot to discuss, so please reply all and connect directly.";

function serializeProfile(profile: Record<string, unknown>): string {
	return JSON.stringify(profile, null, 2);
}

function buildPrompt(context: MutualIntroDraftContext): string {
	return `
Write the body of a mutual introduction connecting ${context.requesterName} and ${context.candidateName}.

Output exactly this structure (no greeting, no sign-off — those are added separately):

Connecting you both because [specific, singular reason for the connection].

${context.requesterName} — [2 sentences: role, what they're focused on, and what makes them relevant to ${context.candidateName}.]

${context.candidateName} — [2 sentences: role, what they're focused on, and what makes them relevant to ${context.requesterName}.]

Rules:
- Use a warm, professional tone.
- Keep it practical and specific to their shared interests.
- Do not mention potentially personal details (health, family status, ethnicity, religion, politics, finances, or private identifiers).
- Do not include a greeting line or sign-off — only the introduction content.

Requester profile:
${serializeProfile(context.requesterProfile)}

Candidate profile:
${serializeProfile(context.candidateProfile)}

Original request message:
${context.requestMessage}

Structured criteria:
${JSON.stringify(context.structuredCriteria, null, 2)}
`;
}

export interface MutualIntroDraftGeneratorDependencies {
	languageModel: LanguageModelV3;
	logger: Logger;
}

export function createMutualIntroDraftGenerator(
	dependencies: MutualIntroDraftGeneratorDependencies,
): MutualIntroDraftGenerator {
	return {
		async generateDraft(params) {
			try {
				const result = await generateText({
					model: dependencies.languageModel,
					system: hostSystemPrompt,
					prompt: buildPrompt(params),
					maxRetries: INTRO_DRAFT_MAX_RETRIES,
					abortSignal: AbortSignal.timeout(INTRO_DRAFT_TIMEOUT_MS),
				});
				const text = result.text.trim();
				return text.length > 0 ? text : INTRO_DRAFT_FALLBACK;
			} catch (error) {
				dependencies.logger.error({
					event: "introductions.draft_generator.failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				return INTRO_DRAFT_FALLBACK;
			}
		},
	};
}
