import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asMessageSid } from "@/modules/kernel/domain";
import { toE164PhoneNumber } from "@/modules/kernel/domain/phone";
import { createWebhookLogRepository } from "@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

const buildMessageSid = () =>
	asMessageSid(`SM${crypto.randomUUID().replace(/-/g, "")}`);

describe("webhook log repository (drizzle)", () => {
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

	it("creates pending logs and skips duplicates", async () => {
		const repo = createWebhookLogRepository({ db: db.db });
		const messageSid = buildMessageSid();

		const first = await repo.createPending({
			source: "twilio",
			requestUrl: "https://example.com/webhook",
			messageSid,
			fromNumber: toE164PhoneNumber("+1234567890"),
			toNumber: toE164PhoneNumber("+1987654321"),
			payload: { test: "data" },
		});

		const second = await repo.createPending({
			source: "twilio",
			requestUrl: "https://example.com/webhook",
			messageSid,
			fromNumber: toE164PhoneNumber("+1234567890"),
			toNumber: toE164PhoneNumber("+1987654321"),
			payload: { test: "data" },
		});

		expect(first.outcome).toBe("created");
		expect(second.outcome).toBe("duplicate");
	});

	it("saves and fetches webhook logs by messageSid", async () => {
		const repo = createWebhookLogRepository({ db: db.db });
		const messageSid = buildMessageSid();

		await repo.save({
			source: "twilio",
			direction: "outbound",
			status: "sent",
			requestUrl: "https://example.com/webhook",
			messageSid,
			fromNumber: toE164PhoneNumber("+1234567890"),
			toNumber: toE164PhoneNumber("+1987654321"),
			payload: { test: "data" },
		});

		const log = await repo.getByMessageSid(messageSid);

		expect(log?.messageSid).toBe(messageSid);
		expect(log?.direction).toBe("outbound");
		expect(log?.status).toBe("sent");
	});

	it("upserts webhook logs and returns null when no updates", async () => {
		const repo = createWebhookLogRepository({ db: db.db });
		const messageSid = buildMessageSid();

		const noUpdate = await repo.upsertByMessageSid({
			source: "twilio",
			messageSid,
		});

		expect(noUpdate).toBeNull();

		const inserted = await repo.upsertByMessageSid({
			source: "twilio",
			messageSid,
			direction: "inbound",
			status: "received",
		});

		expect(inserted?.status).toBe("received");

		const updated = await repo.upsertByMessageSid({
			source: "twilio",
			messageSid,
			direction: "inbound",
			status: "processed",
			requestUrl: "https://example.com/update",
			payload: { ok: true },
		});

		expect(updated?.status).toBe("processed");
		expect(updated?.requestUrl).toBe("https://example.com/update");
	});

	it("updates and reads delivery status", async () => {
		const repo = createWebhookLogRepository({ db: db.db });
		const messageSid = buildMessageSid();

		await repo.save({
			source: "twilio",
			direction: "outbound",
			status: "sent",
			requestUrl: "https://example.com/webhook",
			messageSid,
		});

		const firstUpdate = await repo.updateDeliveryStatus({
			messageSid,
			deliveryStatus: "queued",
			deliveryStatusUpdatedAt: new Date("2024-03-01T10:00:00Z"),
			expectedStatus: null,
		});

		expect(firstUpdate?.previousStatus).toBeNull();
		const statusAfterFirst = await repo.getDeliveryStatus(messageSid);
		expect(statusAfterFirst).toBe("queued");

		await repo.updateDeliveryStatus({
			messageSid,
			deliveryStatus: "sent",
			deliveryStatusUpdatedAt: new Date("2024-03-01T10:05:00Z"),
			expectedStatus: "queued",
		});

		const statusAfterSecond = await repo.getDeliveryStatus(messageSid);
		expect(statusAfterSecond).toBe("sent");
	});

	it("finds stuck delivery statuses older than threshold", async () => {
		const repo = createWebhookLogRepository({ db: db.db });
		const messageSid = buildMessageSid();
		const oldTimestamp = new Date("2024-03-01T00:00:00Z");

		await repo.save({
			source: "twilio",
			direction: "outbound",
			status: "sent",
			requestUrl: "https://example.com/webhook",
			messageSid,
		});

		await repo.updateDeliveryStatus({
			messageSid,
			deliveryStatus: "sent",
			deliveryStatusUpdatedAt: oldTimestamp,
			expectedStatus: null,
		});

		const results = await repo.findStuckDeliveryStatuses({
			olderThan: new Date("2024-03-01T01:00:00Z"),
			limit: 10,
		});

		expect(results).toEqual([{ messageSid, deliveryStatus: "sent" }]);
	});

	it("counts delivery statuses since a timestamp", async () => {
		const repo = createWebhookLogRepository({ db: db.db });
		const sentSid = buildMessageSid();
		const deliveredSid = buildMessageSid();
		const since = new Date("2024-03-01T00:00:00Z");

		await repo.save({
			source: "twilio",
			direction: "outbound",
			status: "sent",
			requestUrl: "https://example.com/webhook",
			messageSid: sentSid,
		});
		await repo.save({
			source: "twilio",
			direction: "outbound",
			status: "sent",
			requestUrl: "https://example.com/webhook",
			messageSid: deliveredSid,
		});

		await repo.updateDeliveryStatus({
			messageSid: sentSid,
			deliveryStatus: "sent",
			deliveryStatusUpdatedAt: new Date("2024-03-01T02:00:00Z"),
			expectedStatus: null,
		});
		await repo.updateDeliveryStatus({
			messageSid: deliveredSid,
			deliveryStatus: "delivered",
			deliveryStatusUpdatedAt: new Date("2024-03-01T03:00:00Z"),
			expectedStatus: null,
		});

		const counts = await repo.countByDeliveryStatus({ since });

		expect(counts.sent).toBe(1);
		expect(counts.delivered).toBe(1);
	});

	describe("tryClaimForProcessing", () => {
		it("claims pending webhook successfully", async () => {
			const repo = createWebhookLogRepository({ db: db.db });
			const messageSid = buildMessageSid();

			await repo.createPending({
				source: "twilio",
				requestUrl: "https://example.com/webhook",
				messageSid,
				fromNumber: toE164PhoneNumber("+1234567890"),
				toNumber: toE164PhoneNumber("+1987654321"),
				payload: {},
			});

			const result = await repo.tryClaimForProcessing({
				messageSid,
				requestUrl: "https://example.com/webhook",
				source: "twilio",
			});

			expect(result).toEqual({ claimed: true });

			const log = await repo.getByMessageSid(messageSid);
			expect(log?.status).toBe("processing");
		});

		it("returns not_found when webhook does not exist", async () => {
			const repo = createWebhookLogRepository({ db: db.db });
			const messageSid = buildMessageSid();

			const result = await repo.tryClaimForProcessing({
				messageSid,
				requestUrl: "https://example.com/webhook",
				source: "twilio",
			});

			expect(result).toEqual({ claimed: false, reason: "not_found" });
		});

		it("returns already_processed when webhook is processed", async () => {
			const repo = createWebhookLogRepository({ db: db.db });
			const messageSid = buildMessageSid();

			await repo.upsertByMessageSid({
				source: "twilio",
				messageSid,
				direction: "inbound",
				status: "processed",
			});

			const result = await repo.tryClaimForProcessing({
				messageSid,
				requestUrl: "https://example.com/webhook",
				source: "twilio",
			});

			expect(result).toEqual({ claimed: false, reason: "already_processed" });
		});

		it("returns already_processing when webhook is already being processed", async () => {
			const repo = createWebhookLogRepository({ db: db.db });
			const messageSid = buildMessageSid();

			await repo.upsertByMessageSid({
				source: "twilio",
				messageSid,
				direction: "inbound",
				status: "processing",
			});

			const result = await repo.tryClaimForProcessing({
				messageSid,
				requestUrl: "https://example.com/webhook",
				source: "twilio",
			});

			expect(result).toEqual({ claimed: false, reason: "already_processing" });
		});

		it("ensures exactly one claim succeeds in concurrent requests", async () => {
			const repo = createWebhookLogRepository({ db: db.db });
			const messageSid = buildMessageSid();

			await repo.createPending({
				source: "twilio",
				requestUrl: "https://example.com/webhook",
				messageSid,
				fromNumber: toE164PhoneNumber("+1234567890"),
				toNumber: toE164PhoneNumber("+1987654321"),
				payload: {},
			});

			const results = await Promise.all([
				repo.tryClaimForProcessing({
					messageSid,
					requestUrl: "https://example.com/webhook",
					source: "twilio",
				}),
				repo.tryClaimForProcessing({
					messageSid,
					requestUrl: "https://example.com/webhook",
					source: "twilio",
				}),
				repo.tryClaimForProcessing({
					messageSid,
					requestUrl: "https://example.com/webhook",
					source: "twilio",
				}),
			]);

			const claimedCount = results.filter((r) => r.claimed).length;
			const failedCount = results.filter((r) => !r.claimed).length;

			expect(claimedCount).toBe(1);
			expect(failedCount).toBe(2);

			const failedResults = results.filter((r) => !r.claimed);
			for (const result of failedResults) {
				if (!result.claimed) {
					expect(result.reason).toBe("already_processing");
				}
			}
		});
	});
});
