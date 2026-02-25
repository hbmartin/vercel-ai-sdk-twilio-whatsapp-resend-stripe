import type { MembershipTier } from "@/modules/memberships/domain";
import type { UserName } from "@/modules/users";

export namespace InvitePageData {
	export interface FetchParams {
		token: string;
	}

	export type ErrorType =
		| "not_found"
		| "expired"
		| "revoked"
		| "already_used"
		| "user_exists"
		| "active_subscription"
		| "not_configured"
		| "unknown";

	export interface SuccessResult {
		status: "success";
		inviteName: UserName;
		tiers: MembershipTier[];
	}

	export interface ErrorResult {
		status: "error";
		errorType: ErrorType;
		errorMessage: string;
	}

	export interface LoadingResult {
		status: "loading";
	}

	export type ServerResult = SuccessResult | ErrorResult;

	export type ClientResult = ServerResult | LoadingResult;
}
