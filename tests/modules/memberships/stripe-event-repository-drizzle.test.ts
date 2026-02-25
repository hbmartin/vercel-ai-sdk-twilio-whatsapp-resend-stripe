import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { stripeWebhookEvent } from "@/modules/kernel/infrastructure/db/schema";
import type { Logger } from "@/modules/kernel/observability";
import type { CreateStripeEventParams } from "@/modules/memberships/application/ports/stripe-event-repository";
import { asStripeEventId } from "@/modules/memberships/domain";
import { createStripeEventRepository } from "@/modules/memberships/testing";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

function createTestLogger(): Logger {
	return {
		debug: vi.fn(),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	};
}

const buildParams = (suffix: string): CreateStripeEventParams => ({
	stripeEventId: asStripeEventId(`evt_${suffix}`),
	eventType: "invoice.paid",
	payload: { test: true },
});

describe("stripe event repository (drizzle integration)", () => {
	const testDb = createPgliteTestDatabase();
	let db: Awaited<typeof testDb>;

	beforeAll(async () => {
		db = await testDb;
	});

	beforeEach(async () => {
		await db.truncate();
	});

	afterAll(async () => {
		await db.close();
	});

	it("returns created when a new event is marked for processing", async () => {
		const logger = createTestLogger();
		const repository = createStripeEventRepository({ db: db.db, logger });
		const params = buildParams("created");

		const result = await repository.markProcessingIfNotProcessed(params);

		expect(result).toEqual({ outcome: "created" });
		const row = await repository.getByStripeEventId(params.stripeEventId);
		expect(row?.status).toBe("processing");
		expect(row?.error).toBeNull();
	});

	it("returns duplicate for already processing and already processed events", async () => {
		const logger = createTestLogger();
		const repository = createStripeEventRepository({ db: db.db, logger });
		const processingParams = buildParams("processing");
		const processedParams = buildParams("processed");

		await repository.markProcessingIfNotProcessed(processingParams);
		const duplicateProcessing =
			await repository.markProcessingIfNotProcessed(processingParams);
		expect(duplicateProcessing).toEqual({
			outcome: "duplicate",
			status: "processing",
		});

		await repository.markProcessingIfNotProcessed(processedParams);
		await repository.markProcessed(processedParams.stripeEventId);
		const duplicateProcessed =
			await repository.markProcessingIfNotProcessed(processedParams);
		expect(duplicateProcessed).toEqual({
			outcome: "duplicate",
			status: "processed",
		});
	});

	it("returns retry and resets state when existing event is in error", async () => {
		const logger = createTestLogger();
		const repository = createStripeEventRepository({ db: db.db, logger });
		const params = buildParams("retry");

		await repository.markProcessingIfNotProcessed(params);
		await repository.markError(params.stripeEventId, "network error");

		const result = await repository.markProcessingIfNotProcessed(params);

		expect(result).toEqual({ outcome: "retry" });
		const row = await repository.getByStripeEventId(params.stripeEventId);
		expect(row?.status).toBe("processing");
		expect(row?.error).toBeNull();
	});

	it("returns error for unexpected persisted status", async () => {
		const logger = createTestLogger();
		const repository = createStripeEventRepository({ db: db.db, logger });
		const params = buildParams("unknown_status");

		await db.db.insert(stripeWebhookEvent).values({
			stripeEventId: params.stripeEventId,
			eventType: params.eventType,
			status: "not_a_known_status",
			payload: params.payload,
			createdAt: new Date("2026-02-24T00:00:00Z"),
		});

		const result = await repository.markProcessingIfNotProcessed(params);

		expect(result.outcome).toBe("error");
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event:
					"memberships.stripe_event_repository.mark_processing_if_not_processed_unexpected_status",
			}),
		);
	});

	it("markProcessed persists processed status and timestamp", async () => {
		const repository = createStripeEventRepository({ db: db.db });
		const params = buildParams("mark_processed");

		await repository.markProcessingIfNotProcessed(params);
		await repository.markProcessed(params.stripeEventId);

		const row = await repository.getByStripeEventId(params.stripeEventId);
		expect(row?.status).toBe("processed");
		expect(row?.processedAt).toBeInstanceOf(Date);
	});

	it("markError persists error status and message", async () => {
		const repository = createStripeEventRepository({ db: db.db });
		const params = buildParams("mark_error");

		await repository.markProcessingIfNotProcessed(params);
		await repository.markError(params.stripeEventId, "processing failed");

		const row = await repository.getByStripeEventId(params.stripeEventId);
		expect(row?.status).toBe("error");
		expect(row?.error).toBe("processing failed");
	});

	it("getByStripeEventId returns null when event does not exist", async () => {
		const repository = createStripeEventRepository({ db: db.db });

		const row = await repository.getByStripeEventId(
			asStripeEventId("evt_nonexistent"),
		);

		expect(row).toBeNull();
	});

	it("logs warning when a processed row is missing processedAt", async () => {
		const logger = createTestLogger();
		const repository = createStripeEventRepository({ db: db.db, logger });
		const stripeEventId = asStripeEventId("evt_missing_processed_at");

		await db.db.insert(stripeWebhookEvent).values({
			stripeEventId,
			eventType: "invoice.paid",
			status: "processed",
			payload: { test: true },
			error: null,
			processedAt: null,
			createdAt: new Date("2026-02-24T00:00:00Z"),
		});

		const row = await repository.getByStripeEventId(stripeEventId);

		expect(row?.status).toBe("processed");
		expect(row?.processedAt).toBeInstanceOf(Date);
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event:
					"memberships.stripe_event_repository.processed_event_missing_timestamp",
			}),
		);
	});

	it("maps unknown row status to error and logs", async () => {
		const logger = createTestLogger();
		const repository = createStripeEventRepository({ db: db.db, logger });
		const stripeEventId = asStripeEventId("evt_unknown_row");

		await db.db.insert(stripeWebhookEvent).values({
			stripeEventId,
			eventType: "invoice.paid",
			status: "something_weird",
			payload: { test: true },
			error: null,
			processedAt: null,
			createdAt: new Date("2026-02-24T00:00:00Z"),
		});

		const row = await repository.getByStripeEventId(stripeEventId);

		expect(row).toMatchObject({
			status: "error",
			error: "Unknown error",
		});
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.stripe_event_repository.unknown_or_error",
			}),
		);
	});
});
