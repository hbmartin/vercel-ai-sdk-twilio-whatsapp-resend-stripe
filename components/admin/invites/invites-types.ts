import type {
	EnrichedExternalProfile,
	FilterListStatus,
} from "@/modules/external-users";
import type {
	InviteToken,
	MembershipInviteListItem,
} from "@/modules/memberships/domain";

export type EnrichedProfileDetail = EnrichedExternalProfile | null;

export type EnrichedProfileDetailEntry =
	| { readonly status: "loading" }
	| { readonly status: "loaded"; readonly data: EnrichedProfileDetail }
	| { readonly status: "error"; readonly error: string };

export type ExternalAuthorityConfigurationState =
	| "loading"
	| "configured"
	| "not-configured";

export type ExternalStatusId = FilterListStatus["id"];

export type ExternalUsersPaginationState =
	| { readonly status: "loading" }
	| { readonly status: "idle-has-more" }
	| { readonly status: "idle-complete" }
	| { readonly status: "error"; readonly message: string };

export interface InviteWithDisplayToken extends MembershipInviteListItem {
	token: InviteToken | null;
}
