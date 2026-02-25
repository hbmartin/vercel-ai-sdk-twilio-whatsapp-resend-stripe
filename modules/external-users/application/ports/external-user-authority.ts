import { z } from "zod";
import type { E164PhoneNumber } from "@/modules/kernel/domain";
import type { ExternalRef, ExternalUser } from "@/modules/users/domain";

export type ExternalUserAuthorityUser = Pick<
	ExternalUser,
	"name" | "email" | "phone" | "externalSource" | "externalRef"
>;

export type ExternalUserAuthorizationResult =
	| { outcome: "authorized"; user: ExternalUserAuthorityUser }
	| { outcome: "unauthorized" };

export interface ListUsersParams {
	search?: string;
	offset?: number;
	limit?: number;
	statusId?: string;
	statusAttributeSlug?: string;
}

export interface ListUsersResult {
	items: ExternalUserAuthorityUser[];
	hasMore: boolean;
	nextOffset: number;
	total?: number;
}

export const filterListStatusSchema = z.object({
	id: z.string(),
	title: z.string(),
});

export type FilterListStatus = z.infer<typeof filterListStatusSchema>;

export const filterListOptionsSchema = z.object({
	attributeId: z.string(),
	attributeSlug: z.string(),
	statuses: z.array(filterListStatusSchema),
});

export type FilterListOptions = z.infer<typeof filterListOptionsSchema>;

export type EnrichedExternalProfile = Record<string, string>;

export interface ExternalUserAuthority {
	authorizeAndGetUser: (params: {
		phone: E164PhoneNumber;
		externalRef?: ExternalRef | undefined;
	}) => Promise<ExternalUserAuthorizationResult>;
	updateUser: (params: ExternalUserAuthorityUser) => Promise<void>;
	updateInviteStatus: (params: { externalRef: ExternalRef }) => Promise<void>;
	listUsers: (params?: ListUsersParams) => Promise<ListUsersResult>;
	getFilterListOptions: () => Promise<FilterListOptions | undefined>;
	getEnrichedProfile?: (params: {
		externalRef: ExternalRef;
	}) => Promise<EnrichedExternalProfile | null>;
}
