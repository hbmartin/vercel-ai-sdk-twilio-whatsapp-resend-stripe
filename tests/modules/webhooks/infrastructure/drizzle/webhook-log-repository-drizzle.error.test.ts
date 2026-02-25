import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Logger } from "@/modules/kernel/observability";

vi.mock("server-only", () => ({}));

interface DbStub {
	select?: () => unknown;
	insert?: () => unknown;
	execute?: () => unknown;
	update?: () => unknown;
}

let db: DbStub = {};

vi.mock("@/modules/kernel/infrastructure/db/index", () => ({
	get db() {
		return db;
	},
}));

const createTestLogger = (): Logger => ({
	debug: vi.fn(),
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
});

describe("webhook log repository error paths", () => {
	beforeEach(() => {
		db = {};
		vi.resetModules();
	});

	describe("getByMessageSid", () => {
		it("returns null and logs when query fails", async () => {
			const logger = createTestLogger();
			db = {
				select: () => {
					throw new Error("connection reset");
				},
			};

			const { createWebhookLogRepository } = await import(
				"@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle"
			);
			const repo = createWebhookLogRepository({ logger });

			const result = await repo.getByMessageSid(
				"SM00000000000000000000000000000001" as Parameters<
					typeof repo.getByMessageSid
				>[0],
			);
			expect(result).toBeNull();
			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "webhooks.repository.get_by_message_sid_failed",
				}),
			);
		});
	});

	describe("getDeliveryStatus", () => {
		it("returns null and logs when query fails", async () => {
			const logger = createTestLogger();
			db = {
				select: () => {
					throw new Error("timeout");
				},
			};

			const { createWebhookLogRepository } = await import(
				"@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle"
			);
			const repo = createWebhookLogRepository({ logger });

			const result = await repo.getDeliveryStatus(
				"SM00000000000000000000000000000001" as Parameters<
					typeof repo.getDeliveryStatus
				>[0],
			);
			expect(result).toBeNull();
			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "webhooks.repository.get_delivery_status_failed",
				}),
			);
		});
	});

	describe("createPending", () => {
		it("returns error outcome and logs when insert fails", async () => {
			const logger = createTestLogger();
			db = {
				insert: () => {
					throw new Error("disk full");
				},
			};

			const { createWebhookLogRepository } = await import(
				"@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle"
			);
			const repo = createWebhookLogRepository({ logger });

			const result = await repo.createPending({
				source: "twilio",
				requestUrl: "https://example.com/webhook",
				messageSid: "SM00000000000000000000000000000001" as Parameters<
					typeof repo.createPending
				>[0]["messageSid"],
				fromNumber: "+14155551234" as Parameters<
					typeof repo.createPending
				>[0]["fromNumber"],
				toNumber: "+14155559999" as Parameters<
					typeof repo.createPending
				>[0]["toNumber"],
				payload: {},
			});

			expect(result).toEqual({ outcome: "error" });
			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "webhooks.repository.create_pending_failed",
				}),
			);
		});
	});

	describe("tryClaimForProcessing", () => {
		it("returns db_error and logs when update fails", async () => {
			const logger = createTestLogger();
			db = {
				update: () => {
					throw new Error("connection reset");
				},
			};

			const { createWebhookLogRepository } = await import(
				"@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle"
			);
			const repo = createWebhookLogRepository({ logger });

			const result = await repo.tryClaimForProcessing({
				messageSid: "SM00000000000000000000000000000001" as Parameters<
					typeof repo.tryClaimForProcessing
				>[0]["messageSid"],
				requestUrl: "https://example.com/webhook",
				source: "twilio",
			});

			expect(result).toEqual({ claimed: false, reason: "db_error" });
			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "webhooks.repository.claim_for_processing_failed",
				}),
			);
		});

		it("returns processing_error when existing record has null status", async () => {
			const logger = createTestLogger();
			db = {
				update: () => ({
					set: () => ({
						where: () => ({
							returning: () => Promise.resolve([]),
						}),
					}),
				}),
				select: () => ({
					from: () => ({
						where: () => ({
							limit: () => Promise.resolve([{ status: null }]),
						}),
					}),
				}),
			};

			const { createWebhookLogRepository } = await import(
				"@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle"
			);
			const repo = createWebhookLogRepository({ logger });

			const result = await repo.tryClaimForProcessing({
				messageSid: "SM00000000000000000000000000000001" as Parameters<
					typeof repo.tryClaimForProcessing
				>[0]["messageSid"],
				requestUrl: "https://example.com/webhook",
				source: "twilio",
			});

			expect(result).toEqual({ claimed: false, reason: "processing_error" });
		});

		it("returns processing_error when existing record has invalid status", async () => {
			const logger = createTestLogger();
			db = {
				update: () => ({
					set: () => ({
						where: () => ({
							returning: () => Promise.resolve([]),
						}),
					}),
				}),
				select: () => ({
					from: () => ({
						where: () => ({
							limit: () =>
								Promise.resolve([{ status: "invalid_status_value" }]),
						}),
					}),
				}),
			};

			const { createWebhookLogRepository } = await import(
				"@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle"
			);
			const repo = createWebhookLogRepository({ logger });

			const result = await repo.tryClaimForProcessing({
				messageSid: "SM00000000000000000000000000000001" as Parameters<
					typeof repo.tryClaimForProcessing
				>[0]["messageSid"],
				requestUrl: "https://example.com/webhook",
				source: "twilio",
			});

			expect(result).toEqual({ claimed: false, reason: "processing_error" });
		});
	});

	describe("upsertByMessageSid", () => {
		it("returns null and logs when insert fails", async () => {
			const logger = createTestLogger();
			db = {
				insert: () => {
					throw new Error("constraint violation");
				},
			};

			const { createWebhookLogRepository } = await import(
				"@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle"
			);
			const repo = createWebhookLogRepository({ logger });

			const result = await repo.upsertByMessageSid({
				source: "twilio",
				messageSid: "SM00000000000000000000000000000001" as Parameters<
					typeof repo.upsertByMessageSid
				>[0]["messageSid"],
				direction: "inbound",
			});

			expect(result).toBeNull();
			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "webhooks.repository.upsert_failed",
				}),
			);
		});
	});

	describe("updateDeliveryStatus", () => {
		it("returns null and logs when query fails", async () => {
			const logger = createTestLogger();
			db = {
				execute: () => {
					throw new Error("connection lost");
				},
			};

			const { createWebhookLogRepository } = await import(
				"@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle"
			);
			const repo = createWebhookLogRepository({ logger });

			const result = await repo.updateDeliveryStatus({
				messageSid: "SM00000000000000000000000000000001" as Parameters<
					typeof repo.updateDeliveryStatus
				>[0]["messageSid"],
				deliveryStatus: "delivered",
				deliveryStatusUpdatedAt: new Date(),
			});

			expect(result).toBeNull();
			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "webhooks.repository.update_delivery_status_failed",
				}),
			);
		});
	});

	describe("findStuckDeliveryStatuses", () => {
		it("returns empty array and logs when query fails", async () => {
			const logger = createTestLogger();
			db = {
				select: () => {
					throw new Error("table not found");
				},
			};

			const { createWebhookLogRepository } = await import(
				"@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle"
			);
			const repo = createWebhookLogRepository({ logger });

			const result = await repo.findStuckDeliveryStatuses({
				olderThan: new Date(),
				limit: 50,
			});

			expect(result).toEqual([]);
			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "webhooks.repository.find_stuck_delivery_status_failed",
				}),
			);
		});
	});

	describe("countByDeliveryStatus", () => {
		it("returns empty record and logs when query fails", async () => {
			const logger = createTestLogger();
			db = {
				select: () => {
					throw new Error("permission denied");
				},
			};

			const { createWebhookLogRepository } = await import(
				"@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle"
			);
			const repo = createWebhookLogRepository({ logger });

			const result = await repo.countByDeliveryStatus({
				since: new Date(),
			});

			expect(result).toEqual({});
			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "webhooks.repository.count_by_delivery_status_failed",
				}),
			);
		});
	});

	describe("save", () => {
		it("logs and swallows errors", async () => {
			const logger = createTestLogger();
			db = {
				insert: () => {
					throw new Error("write failed");
				},
			};

			const { createWebhookLogRepository } = await import(
				"@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle"
			);
			const repo = createWebhookLogRepository({ logger });

			await repo.save({ source: "twilio" });

			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "webhooks.repository.save_failed",
				}),
			);
		});
	});
});
