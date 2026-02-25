import type { MembershipTierId, StripePriceId } from "./ids";

export interface MembershipTier {
	id: MembershipTierId;
	name: string;
	displayPrice: string;
	billingPeriod: "monthly" | "annual";
	trialDays: number;
	benefits: string[];
	stripePriceId: StripePriceId;
}
