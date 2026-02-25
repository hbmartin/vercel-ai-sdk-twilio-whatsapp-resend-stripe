import { and, eq, isNull } from "drizzle-orm";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { IntroductionAdminRecipientRepository } from "@/modules/introductions/application/ports/introduction-admin-recipient-repository";
import { normalizedEmailSchema } from "@/modules/kernel";
import { asUserId, createDatabaseError } from "@/modules/kernel/domain";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db";
import {
	adminActionPermission as adminActionPermissionTable,
	user as userTable,
} from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";

export interface IntroductionAdminRecipientRepositoryDrizzleDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

export function createIntroductionAdminRecipientRepositoryDrizzle(
	dependencies: IntroductionAdminRecipientRepositoryDrizzleDependencies = {},
): IntroductionAdminRecipientRepository {
	const db = dependencies.db ?? defaultDb;
	const logger =
		dependencies.logger ??
		createLogger("introductions.admin-recipients.repository");

	return {
		async listRecipients() {
			try {
				const rows = await db
					.select({
						userId: userTable.id,
						email: userTable.email,
					})
					.from(adminActionPermissionTable)
					.innerJoin(
						userTable,
						eq(userTable.id, adminActionPermissionTable.userId),
					)
					.where(
						and(
							eq(
								adminActionPermissionTable.permissionKey,
								PERMISSION_KEYS.INTRODUCTIONS_WRITE,
							),
							eq(adminActionPermissionTable.scopeType, "global"),
							isNull(adminActionPermissionTable.revokedAt),
						),
					);

				const uniqueByUserId = new Map(rows.map((row) => [row.userId, row]));
				return [...uniqueByUserId.values()].map((row) => ({
					userId: asUserId(row.userId),
					email: normalizedEmailSchema.parse(row.email),
				}));
			} catch (error) {
				logger.error({
					event: "introductions.admin-recipients.list_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("list introductions admin recipients", error);
			}
		},
	};
}
