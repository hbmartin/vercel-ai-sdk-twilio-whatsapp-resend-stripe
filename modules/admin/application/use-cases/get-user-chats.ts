import type { UserId } from "@/modules/kernel/domain";
import { PERMISSION_KEYS, validatePaginationParams } from "../../domain";
import type {
	AdminMessagesRepository,
	GetUserChatsResult,
} from "../ports/admin-messages-repository";
import type { createAssertPermission } from "./assert-permission";

export namespace GetUserChats {
	export interface Params {
		actorUserId: UserId;
		targetUserId: UserId;
		page: number;
		limit: number;
	}
}

export interface GetUserChatsDependencies {
	messagesRepository: AdminMessagesRepository;
	assertPermission: ReturnType<typeof createAssertPermission>;
}

export function createGetUserChats(dependencies: GetUserChatsDependencies) {
	const { messagesRepository, assertPermission } = dependencies;

	return async function getUserChats(
		params: GetUserChats.Params,
	): Promise<GetUserChatsResult> {
		await assertPermission({
			actorUserId: params.actorUserId,
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
			scope: { scopeType: "global" },
		});

		validatePaginationParams(params.page, params.limit);

		return messagesRepository.getUserChats({
			userId: params.targetUserId,
			page: params.page,
			limit: params.limit,
		});
	};
}
