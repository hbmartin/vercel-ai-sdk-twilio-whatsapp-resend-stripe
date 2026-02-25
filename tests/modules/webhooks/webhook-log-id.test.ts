import { describe, expect, it } from "vitest";
import { asWebhookLogId } from "@/modules/webhooks";

describe("asWebhookLogId", () => {
	it("returns branded id for non-empty strings", () => {
		const id = asWebhookLogId("log-123");
		expect(id).toBe("log-123");
	});

	it("throws for empty or whitespace strings", () => {
		expect(() => asWebhookLogId("")).toThrow(
			"WebhookLogId must be a non-empty string",
		);
		expect(() => asWebhookLogId(" ")).toThrow(
			"WebhookLogId must be a non-empty string",
		);
	});
});
