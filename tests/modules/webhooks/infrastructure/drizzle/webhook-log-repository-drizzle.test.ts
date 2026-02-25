import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asMessageSid } from "@/modules/kernel/domain/ids";
import { toE164PhoneNumber } from "@/modules/kernel/domain/phone";
import { createWebhookLogRepository } from "@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

describe("createWebhookLogRepository", () => {
	let db: Awaited<ReturnType<typeof createPgliteTestDatabase>>;

	beforeAll(async () => {
		db = await createPgliteTestDatabase();
	});

	beforeEach(async () => {
		await db.truncate();
	});

	afterAll(async () => {
		await db.close();
	});

	it("creates and claims a pending webhook", async () => {
		const repo = createWebhookLogRepository({ db: db.db });
		const messageSid = asMessageSid("SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");

		const created = await repo.createPending({
			source: "twilio",
			requestUrl: "https://example.com/webhook",
			messageSid,
			fromNumber: toE164PhoneNumber("+15551110000"),
			toNumber: toE164PhoneNumber("+15551119999"),
			payload: { messageSid },
		});
		expect(created.outcome).toBe("created");

		const claim = await repo.tryClaimForProcessing({
			source: "twilio",
			requestUrl: "https://example.com/webhook",
			messageSid,
		});
		expect(claim.claimed).toBe(true);
	});

	it("upserts webhook log and updates delivery status", async () => {
		const repo = createWebhookLogRepository({ db: db.db });
		const messageSid = asMessageSid("SMbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");

		await repo.upsertByMessageSid({
			source: "twilio",
			messageSid,
			requestUrl: "https://example.com/webhook",
			fromNumber: toE164PhoneNumber("+15550000000"),
			toNumber: toE164PhoneNumber("+15550000001"),
			payload: { sid: messageSid },
			deliveryStatus: "sent",
		});
		await repo.updateDeliveryStatus({
			messageSid,
			deliveryStatus: "delivered",
			deliveryStatusUpdatedAt: new Date("2024-01-01T00:10:00.000Z"),
		});

		const status = await repo.getDeliveryStatus(messageSid);
		expect(status).toBe("delivered");
	});
});
