import type { Geo } from "@vercel/functions";
import type { ModelMessage } from "ai";
import { brandName } from "@/modules/branding";
import type { EdgeConfigPort } from "@/modules/kernel/application/ports/edge-config";
import { getAvatarName } from "@/modules/kernel/config/avatar";
import {
	isPendingPaymentUserStatus,
	type UserStatus,
} from "@/modules/kernel/domain";
import type { OnboardingRecord } from "@/modules/users";
import { hostSystemPrompt } from "./default-system-prompt";
import { buildOnboardingSystemPrompt } from "./onboarding-prompt";

export { hostSystemPrompt } from "./default-system-prompt";
export { DEMO_SYSTEM_PROMPT } from "./demo-prompt";
export {
	buildOnboardingSystemPrompt,
	type OnboardingBranding,
} from "./onboarding-prompt";

const resolvedBrandName = brandName ?? "App";
const resolvedAvatarName = getAvatarName();

export const PRE_PAYMENT_SYSTEM_PROMPT = `
You are assisting someone invited to join ${resolvedBrandName}. Your role:

1. Answer questions about membership benefits and the community
2. Build excitement about what makes the community special
3. Guide them to payment when they express readiness

## Important Guidelines
- Be warm and welcoming, not pushy about payment
- Focus on their questions and interests
- When they indicate readiness ("I want to join", "How do I pay?"), use the sendPaymentLink tool
- Do NOT discuss topics unrelated to membership
- You have limited capabilities; full AI features unlock after membership

Available tool: sendPaymentLink - Use when user wants to proceed with payment
`;

const NEW_MEMBER_INTRODUCTION_PROMPT = `
Introduce yourself to this new person with a message like:
Hi {{first_name}} — I'm ${resolvedAvatarName}, your concierge for the Sovereign Lifestyle. You've been approved for the ${resolvedBrandName} founding cohort!


I curate introductions, dinners, events, and investment opportunities tailored to you. Everything runs through this conversation.


Let's start with two quick questions so I can calibrate your experience. If it’s easier, you can reply to me with a voice note.


1. How much time do you want to give ${resolvedBrandName} each week?
2. What are your ideal outcomes — deeper relationships, unique experiences, strategic investments?
`;

const INTRO_TOOL_USAGE_PROMPT = `
Tool guidance:
- If an active onboarded member explicitly asks for an introduction to a person/profile type, call requestIntro.
- Ask a brief follow-up only when the request is too vague to extract useful criteria.
- Otherwise infer structured fields from the message and submit immediately.
- If the user asks about their pending introductions or wants a status update, call lookupIntroRequests.
- If the user asks about progress on a specific introduction, call checkConsentStatus with the request ID.
- Never reveal internal workflow details (candidate names, consent stages) — use friendly language like "we're working on finding a great match".
`;

export interface RequestHints {
	latitude: Geo["latitude"];
	longitude: Geo["longitude"];
	city: Geo["city"];
	country: Geo["country"];
}

export const getRequestPromptFromHints = (requestHints: RequestHints) => `\
About the origin of user's request:
- lat: ${requestHints.latitude}
- lon: ${requestHints.longitude}
- city: ${requestHints.city}
- country: ${requestHints.country}
`;

export const systemPrompt = ({
	requestHints,
}: {
	selectedChatModel: string;
	requestHints: RequestHints;
}) => {
	const requestPrompt = getRequestPromptFromHints(requestHints);
	return `${hostSystemPrompt}\n\n${requestPrompt}`;
};

export async function buildSystemPrompt({
	user,
	history,
	edgeConfig,
	requestHints,
	resolveEnrichedFields,
}: {
	user: {
		name: string;
		status: UserStatus;
		onboardingProfile?: OnboardingRecord | undefined;
		onboardingSummary?: string | undefined;
		email: string;
	};
	history: ModelMessage[];
	edgeConfig?: EdgeConfigPort | undefined;
	requestHints?: RequestHints | undefined;
	resolveEnrichedFields?: () => Promise<Record<string, string> | undefined>;
}): Promise<string> {
	let hints = "";
	if (requestHints !== undefined) {
		hints = getRequestPromptFromHints(requestHints);
	}

	if (user.onboardingProfile === null || user.onboardingProfile === undefined) {
		const enrichedFields = resolveEnrichedFields
			? await resolveEnrichedFields()
			: undefined;
		const onboardingPrompt = buildOnboardingSystemPrompt(
			{
				userName: user.name ?? "Member",
				userEmail: user.email,
				enrichedFields,
			},
			{ brandName: resolvedBrandName, avatarName: resolvedAvatarName },
		);
		return `${onboardingPrompt}\n${hints}`;
	}

	const isPrePaymentUser = isPendingPaymentUserStatus(user.status);

	if (isPrePaymentUser) {
		return `${PRE_PAYMENT_SYSTEM_PROMPT}\n${hints}\nUser's Name: ${user.name ?? "Member"}`;
	}

	const basePrompt =
		(await edgeConfig?.getString("hostSystemPrompt")) ?? hostSystemPrompt;

	const firstMessagePrompt =
		history.length === 1 ? NEW_MEMBER_INTRODUCTION_PROMPT : "";

	const profileSummary = user.onboardingSummary
		? `\n\nMember Profile Summary:\n${user.onboardingSummary}`
		: "";

	return `${basePrompt}
${firstMessagePrompt}
${INTRO_TOOL_USAGE_PROMPT}
${hints}
User's Name: ${user.name ?? "Member"}${profileSummary}`;
}
