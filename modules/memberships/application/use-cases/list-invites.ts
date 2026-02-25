import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { InviteStatus, MembershipInviteListItem } from "../../domain";
import type {
	InviteListParams,
	InviteRepository,
} from "../ports/invite-repository";

export namespace ListInvites {
	export interface Params {
		status?: InviteStatus | undefined;
		search?: string | undefined;
		limit?: number | undefined;
		offset?: number | undefined;
	}

	export interface Result {
		invites: MembershipInviteListItem[];
		total: number;
	}
}

export interface ListInvitesDependencies {
	inviteRepository: InviteRepository;
	logger?: Logger | undefined;
}

export function createListInvites(dependencies: ListInvitesDependencies) {
	const { inviteRepository } = dependencies;
	const logger =
		dependencies.logger ?? createLogger("memberships.list_invites");

	return async function listInvites(
		params: ListInvites.Params,
	): Promise<ListInvites.Result> {
		const listParams: InviteListParams = {
			filters: {
				status: params.status,
				search: params.search,
			},
			limit: params.limit,
			offset: params.offset,
		};

		logger.info({
			event: "memberships.list_invites.started",
			details: {
				status: params.status,
				hasSearch: !!params.search,
				limit: params.limit,
				offset: params.offset,
			},
		});

		const result = await inviteRepository.list(listParams);

		logger.info({
			event: "memberships.list_invites.completed",
			details: {
				resultCount: result.invites.length,
				total: result.total,
			},
		});

		return result;
	};
}
