import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { IdValidationError } from "@/modules/kernel/domain/errors";
import { parseScheduledMessageRow } from "@/modules/kernel/infrastructure/db/scheduled-message-row";
import type { scheduledMessage } from "@/modules/kernel/infrastructure/db/schema";

const VALID_MESSAGE_SID = "SM1234567890abcdef1234567890abcdef";

function buildScheduledMessageRow(): typeof scheduledMessage.$inferSelect {
	return {
		id: "sched-uuid",
		templateId: "template-uuid",
		contentSid: "HX123",
		contentVariables: { "1": "John" },
		recipients: ["whatsapp:+14155552671"],
		scheduledAt: new Date(),
		status: "pending",
		results: {
			sent: [{ phone: "+14155552671", messageSid: VALID_MESSAGE_SID }],
			failed: [{ phone: "+14155552672", error: "bad" }],
		},
		error: null,
		processedAt: null,
		createdAt: new Date(),
		createdBy: "admin@example.com",
	};
}

describe("parseScheduledMessageRow", () => {
	it("parses and normalizes jsonb fields", () => {
		const row = buildScheduledMessageRow();

		const parsed = parseScheduledMessageRow(row);

		expect(parsed.contentVariables).toEqual({ "1": "John" });
		expect(parsed.recipients).toEqual(["+14155552671"]);
		expect(parsed.results?.sent[0]?.messageSid).toBe(VALID_MESSAGE_SID);
	});

	it("throws when recipients are invalid", () => {
		const row = buildScheduledMessageRow();
		Reflect.set(row, "recipients", ["not-a-phone"]);

		expect(() => parseScheduledMessageRow(row)).toThrow(ZodError);
	});

	it("throws when content variables are invalid", () => {
		const row = buildScheduledMessageRow();
		Reflect.set(row, "contentVariables", { "1": 2 });

		expect(() => parseScheduledMessageRow(row)).toThrow(ZodError);
	});

	it("throws when results contain invalid message sids", () => {
		const row = buildScheduledMessageRow();
		Reflect.set(row, "results", {
			sent: [{ phone: "+14155552671", messageSid: "bad" }],
			failed: [],
		});

		expect(() => parseScheduledMessageRow(row)).toThrow(IdValidationError);
	});

	it("accepts null jsonb fields", () => {
		const row = buildScheduledMessageRow();
		Reflect.set(row, "contentVariables", null);
		Reflect.set(row, "results", null);

		const parsed = parseScheduledMessageRow(row);

		expect(parsed.contentVariables).toBeNull();
		expect(parsed.results).toBeNull();
	});
});
