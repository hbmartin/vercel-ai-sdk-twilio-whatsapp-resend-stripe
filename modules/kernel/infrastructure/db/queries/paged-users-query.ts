import { and, eq, ilike, max, or, sql } from "drizzle-orm";
import {
	chat as chatTable,
	message as messageTable,
	user as userTable,
} from "@/modules/kernel/infrastructure/db/schema";
import { escapeLikePattern } from "@/modules/kernel/infrastructure/db/sql/escape-like-pattern";
import type { DbLike } from "@/modules/kernel/infrastructure/db/types";

export type UserKindForQuery = "internal" | "external";

export interface BuildPagedUsersQueryParams {
	db: DbLike;
	page: number;
	limit: number;
	search?: string | undefined;
	kind?: UserKindForQuery | undefined;
}

function createLastMessageSubquery(db: DbLike) {
	return db
		.select({
			userId: chatTable.userId,
			lastMessageAt: max(messageTable.createdAt).as("lastMessageAt"),
		})
		.from(messageTable)
		.innerJoin(chatTable, eq(messageTable.chatId, chatTable.id))
		.where(eq(messageTable.role, "user"))
		.groupBy(chatTable.userId)
		.as("lastMsg");
}

type LastMessageSubquery = ReturnType<typeof createLastMessageSubquery>;

export function buildLastMessageSubquery(db: DbLike): LastMessageSubquery {
	return createLastMessageSubquery(db);
}

export function buildPagedUsersQuery(params: BuildPagedUsersQueryParams) {
	const { db, page, limit, search, kind } = params;
	const offset = (page - 1) * limit;

	const searchFilter = search
		? or(
				ilike(userTable.name, `%${escapeLikePattern(search)}%`),
				ilike(userTable.email, `%${escapeLikePattern(search)}%`),
				ilike(userTable.phone, `%${escapeLikePattern(search)}%`),
			)
		: undefined;

	const kindFilter = kind ? eq(userTable.kind, kind) : undefined;

	const whereFilter =
		searchFilter && kindFilter
			? and(searchFilter, kindFilter)
			: (searchFilter ?? kindFilter);

	const lastMessageSubquery = buildLastMessageSubquery(db);

	return db
		.select({
			id: userTable.id,
			email: userTable.email,
			phone: userTable.phone,
			name: userTable.name,
			kind: userTable.kind,
			status: userTable.status,
			externalSource: userTable.externalSource,
			externalRef: userTable.externalRef,
			lastExternalVerificationAt: userTable.lastExternalVerificationAt,
			isTotpEnabled: userTable.isTotpEnabled,
			lastMessageAt: lastMessageSubquery.lastMessageAt,
			total: sql<number>`count(${userTable.id}) OVER()`.as("total"),
		})
		.from(userTable)
		.leftJoin(lastMessageSubquery, eq(userTable.id, lastMessageSubquery.userId))
		.where(whereFilter)
		.orderBy(userTable.email)
		.limit(limit)
		.offset(offset);
}
