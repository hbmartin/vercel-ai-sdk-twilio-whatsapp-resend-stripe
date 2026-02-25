import type { ToolName } from "./contracts";
import {
	checkConsentStatusDescriptor,
	completeOnboardingDescriptor,
	confirmConnectionDescriptor,
	lookupIntroRequestsDescriptor,
	requestIntroDescriptor,
	respondToConsentRequestDescriptor,
	sendPaymentLinkDescriptor,
	submitIntroFeedbackDescriptor,
} from "./tool-descriptors";
import {
	createToolResolutionRegistry,
	type ToolResolutionDescriptor,
} from "./tool-resolution-registry";

const descriptors = {
	sendPaymentLink: sendPaymentLinkDescriptor,
	completeOnboarding: completeOnboardingDescriptor,
	requestIntro: requestIntroDescriptor,
	lookupIntroRequests: lookupIntroRequestsDescriptor,
	checkConsentStatus: checkConsentStatusDescriptor,
	respondToConsentRequest: respondToConsentRequestDescriptor,
	confirmConnection: confirmConnectionDescriptor,
	submitIntroFeedback: submitIntroFeedbackDescriptor,
} satisfies { [K in ToolName]: ToolResolutionDescriptor<K> };

const registry = createToolResolutionRegistry(descriptors);

export const resolveResponseFromToolResults =
	registry.resolveResponseFromToolResults;
export const isFailedToolResolution = registry.isFailedToolResolution;
export { ONBOARDING_COMPLETE_RESPONSE } from "./tool-descriptors";
