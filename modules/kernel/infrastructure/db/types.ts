import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

export type DbClient = PgDatabase<PgQueryResultHKT, Record<string, unknown>>;

export type DbTransaction = Parameters<
	Parameters<DbClient["transaction"]>[0]
>[0];

export type DbLike = DbClient | DbTransaction;
