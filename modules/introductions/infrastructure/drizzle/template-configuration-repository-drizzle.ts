import { eq } from "drizzle-orm";
import type {
	TemplateConfigRecord,
	TemplateConfigurationRepository,
} from "@/modules/introductions/application/ports/template-configuration-repository";
import { createDatabaseError } from "@/modules/kernel/domain";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { templateConfiguration } from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";

export interface TemplateConfigurationRepositoryDrizzleDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

function mapRow(
	row: typeof templateConfiguration.$inferSelect,
): TemplateConfigRecord {
	return {
		id: row.id,
		actionKey: row.actionKey,
		contentSid: row.contentSid,
		description: row.description ?? undefined,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

export function createTemplateConfigurationRepositoryDrizzle(
	dependencies: TemplateConfigurationRepositoryDrizzleDependencies = {},
): TemplateConfigurationRepository {
	const db = dependencies.db ?? defaultDb;
	const logger =
		dependencies.logger ??
		createLogger("introductions.template-config.repository");

	return {
		async getByActionKey(params: { actionKey: string }) {
			try {
				const [row] = await db
					.select()
					.from(templateConfiguration)
					.where(eq(templateConfiguration.actionKey, params.actionKey))
					.limit(1);
				return row ? mapRow(row) : undefined;
			} catch (error) {
				logger.error({
					event: "template_config.repository.get_by_action_key_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("get template config by action key", error);
			}
		},

		async upsert(params: {
			actionKey: string;
			contentSid: string;
			description?: string | undefined;
		}) {
			try {
				await db
					.insert(templateConfiguration)
					.values({
						actionKey: params.actionKey,
						contentSid: params.contentSid,
						description: params.description ?? null,
					})
					.onConflictDoUpdate({
						target: templateConfiguration.actionKey,
						set: {
							contentSid: params.contentSid,
							description: params.description ?? null,
							updatedAt: new Date(),
						},
					});
			} catch (error) {
				logger.error({
					event: "template_config.repository.upsert_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("upsert template configuration", error);
			}
		},
	};
}
