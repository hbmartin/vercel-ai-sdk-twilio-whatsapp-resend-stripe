import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { createDatabaseError } from "@/modules/kernel/domain";
import { withDatabaseErrorDetails } from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { queryRowsSchema } from "@/modules/kernel/infrastructure/db/query-rows";
import { stripeWebhookEvent } from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	CreateStripeEventParams,
	MarkProcessingResult,
	StripeEventRepository,
	StripeWebhookEvent,
} from "../../application/ports/stripe-event-repository";
import { asStripeEventId, type StripeEventId } from "../../domain";

export interface StripeEventRepositoryDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

function mapRowToEvent(
	row: typeof stripeWebhookEvent.$inferSelect,
	logger: Logger,
): StripeWebhookEvent {
	const base = {
		id: row.id,
		stripeEventId: asStripeEventId(row.stripeEventId),
		eventType: row.eventType,
		payload: row.payload,
		createdAt: row.createdAt,
	};
	const logDetails = {
		id: row.id,
		stripeEventId: row.stripeEventId,
		eventType: row.eventType,
		status: row.status,
	};

	switch (row.status) {
		case "pending":
		case "processing":
			return {
				...base,
				status: row.status,
				error: null,
				processedAt: null,
			};
		case "processed":
			if (!row.processedAt) {
				logger.warn({
					event:
						"memberships.stripe_event_repository.processed_event_missing_timestamp",
					details: logDetails,
				});
			}
			return {
				...base,
				status: row.status,
				error: null,
				processedAt: row.processedAt ?? new Date(),
			};
		default:
			logger.error({
				event: "memberships.stripe_event_repository.unknown_or_error",
				details: logDetails,
			});
			return {
				...base,
				status: "error",
				error: row.error ?? "Unknown error",
				processedAt: row.processedAt,
			};
	}
}

export function createStripeEventRepository(
	dependencies: StripeEventRepositoryDependencies = {},
): StripeEventRepository {
	const db = dependencies.db ?? defaultDb;
	const logger =
		dependencies.logger ?? createLogger("memberships.stripe_event_repository");

	return {
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: idempotent upsert with conflict handling
		async markProcessingIfNotProcessed(
			params: CreateStripeEventParams,
		): Promise<MarkProcessingResult> {
			try {
				const result = await db.execute(sql`
					INSERT INTO "StripeWebhookEvent" (
						"stripeEventId",
						"eventType",
						"status",
						"payload",
						"createdAt"
					)
					VALUES (
						${params.stripeEventId},
						${params.eventType},
						'processing',
						${JSON.stringify(params.payload)}::jsonb,
						NOW()
					)
					ON CONFLICT ("stripeEventId")
					DO NOTHING
					RETURNING "id"
				`);

				const rows = queryRowsSchema(z.object({ id: z.string() })).parse(
					result,
				);
				if (rows.length > 0) {
					return { outcome: "created" };
				}

				const existing = await db
					.select()
					.from(stripeWebhookEvent)
					.where(eq(stripeWebhookEvent.stripeEventId, params.stripeEventId))
					.limit(1);

				if (existing.length > 0) {
					const row = existing[0];
					if (!row) {
						return { outcome: "duplicate", status: "processing" };
					}

					if (row.status === "error") {
						await db
							.update(stripeWebhookEvent)
							.set({
								status: "processing",
								error: null,
								processedAt: null,
							})
							.where(
								eq(stripeWebhookEvent.stripeEventId, params.stripeEventId),
							);
						return { outcome: "retry" };
					}

					if (
						row.status === "pending" ||
						row.status === "processing" ||
						row.status === "processed"
					) {
						return { outcome: "duplicate", status: row.status };
					}

					const unexpectedStatusError = createDatabaseError(
						"mark stripe event processing",
						`Stripe webhook event ${params.stripeEventId} has unexpected status ${row.status}.`,
						{ stripeEventId: params.stripeEventId, status: row.status },
					);
					logger.error({
						event:
							"memberships.stripe_event_repository.mark_processing_if_not_processed_unexpected_status",
						error: unexpectedStatusError.message,
						exception: unexpectedStatusError,
						details: { stripeEventId: params.stripeEventId },
					});
					return { outcome: "error", error: unexpectedStatusError };
				}

				const inconsistentError = createDatabaseError(
					"mark stripe event processing",
					`Stripe webhook event insert returned no rows and no existing record found for ${params.stripeEventId}.`,
					{ stripeEventId: params.stripeEventId },
				);
				logger.error({
					event:
						"memberships.stripe_event_repository.mark_processing_if_not_processed_inconsistent_state",
					error: inconsistentError.message,
					exception: inconsistentError,
					details: { stripeEventId: params.stripeEventId },
				});
				return { outcome: "error", error: inconsistentError };
			} catch (error) {
				logger.error({
					event:
						"memberships.stripe_event_repository.mark_processing_if_not_processed_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{ stripeEventId: params.stripeEventId },
						error,
					),
				});
				return {
					outcome: "error",
					error: error instanceof Error ? error : new Error(String(error)),
				};
			}
		},

		async markProcessed(stripeEventId: StripeEventId): Promise<void> {
			try {
				await db
					.update(stripeWebhookEvent)
					.set({
						status: "processed",
						processedAt: new Date(),
					})
					.where(eq(stripeWebhookEvent.stripeEventId, stripeEventId));
			} catch (error) {
				logger.error({
					event: "memberships.stripe_event_repository.mark_processed_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ stripeEventId }, error),
				});
				throw createDatabaseError("mark stripe event processed", error, {
					stripeEventId,
				});
			}
		},

		async markError(
			stripeEventId: StripeEventId,
			errorMsg: string,
		): Promise<void> {
			try {
				await db
					.update(stripeWebhookEvent)
					.set({
						status: "error",
						error: errorMsg,
						processedAt: new Date(),
					})
					.where(eq(stripeWebhookEvent.stripeEventId, stripeEventId));
			} catch (error) {
				logger.error({
					event: "memberships.stripe_event_repository.mark_error_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ stripeEventId }, error),
				});
				throw createDatabaseError("mark stripe event error", error, {
					stripeEventId,
				});
			}
		},

		async getByStripeEventId(
			stripeEventId: StripeEventId,
		): Promise<StripeWebhookEvent | null> {
			try {
				const [row] = await db
					.select()
					.from(stripeWebhookEvent)
					.where(eq(stripeWebhookEvent.stripeEventId, stripeEventId))
					.limit(1);
				return row ? mapRowToEvent(row, logger) : null;
			} catch (error) {
				logger.error({
					event:
						"memberships.stripe_event_repository.get_by_stripe_event_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ stripeEventId }, error),
				});
				throw createDatabaseError("get stripe event by id", error, {
					stripeEventId,
				});
			}
		},
	};
}
