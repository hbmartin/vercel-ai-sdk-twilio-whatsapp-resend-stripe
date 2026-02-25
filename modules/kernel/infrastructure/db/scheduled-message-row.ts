import type { z } from "zod";
import { buildDatabaseErrorLogFields } from "@/modules/kernel/infrastructure/db/db-error-details";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { scheduledMessage } from "./schema";
import {
	scheduledMessageContentVariablesSchema,
	scheduledMessageRecipientsSchema,
	scheduledMessageResultsSchema,
} from "./schema";

export interface ScheduledMessageRowParserDependencies {
	logger?: Logger;
}

function parseScheduledMessageField<T>(params: {
	field: "contentVariables" | "recipients" | "results";
	value: unknown;
	schema: z.ZodType<T>;
	logger: Logger;
	rowId: string;
}): T {
	const result = params.schema.safeParse(params.value);
	if (!result.success) {
		params.logger.error(
			buildDatabaseErrorLogFields({
				event: "scheduled_message.row_validation_failed",
				error: result.error,
				context: {
					field: params.field,
					scheduledMessageId: params.rowId,
				},
			}),
		);
		throw result.error;
	}
	return result.data;
}

export function parseScheduledMessageRow(
	row: typeof scheduledMessage.$inferSelect,
	dependencies: ScheduledMessageRowParserDependencies = {},
): typeof scheduledMessage.$inferSelect {
	const logger =
		dependencies.logger ?? createLogger("scheduled_message.row_parser");

	const contentVariables =
		row.contentVariables === null
			? null
			: parseScheduledMessageField({
					field: "contentVariables",
					value: row.contentVariables,
					schema: scheduledMessageContentVariablesSchema,
					logger,
					rowId: row.id,
				});

	const recipients = parseScheduledMessageField({
		field: "recipients",
		value: row.recipients,
		schema: scheduledMessageRecipientsSchema,
		logger,
		rowId: row.id,
	});

	const results =
		row.results === null
			? null
			: parseScheduledMessageField({
					field: "results",
					value: row.results,
					schema: scheduledMessageResultsSchema,
					logger,
					rowId: row.id,
				});

	return {
		...row,
		contentVariables,
		recipients,
		results,
	};
}
