import { describe, expect, it } from "vitest";
import {
	asIntroductionId,
	asIntroductionRequestId,
	IntroductionAlreadyExistsError,
	IntroductionCandidateNotFoundError,
	IntroductionInvalidPairError,
	IntroductionMessageTooShortError,
	IntroductionRequestNotFoundError,
	introductionOriginalMessageSchema,
	introductionOriginalMessagesSchema,
	introductionStructuredCriteriaSchema,
	MIN_INTRODUCTION_MESSAGE_LENGTH,
} from "@/modules/introductions/domain";

describe("domain ids", () => {
	describe("asIntroductionRequestId", () => {
		it("returns the branded id for a valid string", () => {
			const id = asIntroductionRequestId("req-123");
			expect(id).toBe("req-123");
		});

		it("throws for empty string", () => {
			expect(() => asIntroductionRequestId("")).toThrow();
		});

		it("throws for whitespace-only string", () => {
			expect(() => asIntroductionRequestId("   ")).toThrow();
		});
	});

	describe("asIntroductionId", () => {
		it("returns the branded id for a valid string", () => {
			const id = asIntroductionId("intro-456");
			expect(id).toBe("intro-456");
		});

		it("throws for empty string", () => {
			expect(() => asIntroductionId("")).toThrow();
		});

		it("throws for whitespace-only string", () => {
			expect(() => asIntroductionId("   ")).toThrow();
		});
	});
});

describe("domain errors", () => {
	it("IntroductionRequestNotFoundError has correct properties", () => {
		const error = new IntroductionRequestNotFoundError();
		expect(error.name).toBe("IntroductionRequestNotFoundError");
		expect(error.code).toBe("introductions.request_not_found");
		expect(error.category).toBe("not_found");
		expect(error.message).toBe("Introduction request not found.");
	});

	it("IntroductionCandidateNotFoundError has correct properties", () => {
		const error = new IntroductionCandidateNotFoundError();
		expect(error.name).toBe("IntroductionCandidateNotFoundError");
		expect(error.code).toBe("introductions.candidate_not_found");
		expect(error.category).toBe("not_found");
	});

	it("IntroductionAlreadyExistsError stores introducedAtIso", () => {
		const iso = "2026-01-15T00:00:00.000Z";
		const error = new IntroductionAlreadyExistsError(iso);
		expect(error.name).toBe("IntroductionAlreadyExistsError");
		expect(error.code).toBe("introductions.already_exists");
		expect(error.category).toBe("conflict");
		expect(error.introducedAtIso).toBe(iso);
		expect(error.details).toEqual({ introducedAt: iso });
	});

	it("IntroductionMessageTooShortError stores minChars", () => {
		const error = new IntroductionMessageTooShortError(100);
		expect(error.name).toBe("IntroductionMessageTooShortError");
		expect(error.code).toBe("introductions.message_too_short");
		expect(error.category).toBe("bad_request");
		expect(error.minChars).toBe(100);
		expect(error.message).toContain("100");
	});

	it("IntroductionInvalidPairError has correct properties", () => {
		const error = new IntroductionInvalidPairError();
		expect(error.name).toBe("IntroductionInvalidPairError");
		expect(error.code).toBe("introductions.invalid_pair");
		expect(error.category).toBe("bad_request");
		expect(error.message).toContain("themselves");
	});
});

describe("domain schemas", () => {
	describe("introductionOriginalMessageSchema", () => {
		it("parses a valid message", () => {
			const result = introductionOriginalMessageSchema.safeParse({
				text: "Hello",
				channel: "chat",
			});
			expect(result.success).toBe(true);
		});

		it("parses a message with all optional fields", () => {
			const result = introductionOriginalMessageSchema.safeParse({
				messageId: "msg-1",
				text: "Hello",
				createdAt: "2026-01-01T00:00:00.000Z",
				channel: "chat",
				metadata: { key: "value" },
			});
			expect(result.success).toBe(true);
		});

		it("rejects missing text", () => {
			const result = introductionOriginalMessageSchema.safeParse({
				channel: "chat",
			});
			expect(result.success).toBe(false);
		});

		it("rejects empty text", () => {
			const result = introductionOriginalMessageSchema.safeParse({
				text: "",
				channel: "chat",
			});
			expect(result.success).toBe(false);
		});

		it("rejects invalid channel", () => {
			const result = introductionOriginalMessageSchema.safeParse({
				text: "Hello",
				channel: "email",
			});
			expect(result.success).toBe(false);
		});

		it("rejects invalid createdAt format", () => {
			const result = introductionOriginalMessageSchema.safeParse({
				text: "Hello",
				channel: "chat",
				createdAt: "not-a-date",
			});
			expect(result.success).toBe(false);
		});
	});

	describe("introductionOriginalMessagesSchema", () => {
		it("parses an array with at least one message", () => {
			const result = introductionOriginalMessagesSchema.safeParse([
				{ text: "Hello", channel: "chat" },
			]);
			expect(result.success).toBe(true);
		});

		it("rejects an empty array", () => {
			const result = introductionOriginalMessagesSchema.safeParse([]);
			expect(result.success).toBe(false);
		});
	});

	describe("introductionStructuredCriteriaSchema", () => {
		it("parses a record of string keys with unknown values", () => {
			const result = introductionStructuredCriteriaSchema.safeParse({
				industry: "fintech",
				experience: 5,
			});
			expect(result.success).toBe(true);
		});

		it("parses an empty object", () => {
			const result = introductionStructuredCriteriaSchema.safeParse({});
			expect(result.success).toBe(true);
		});
	});

	it("MIN_INTRODUCTION_MESSAGE_LENGTH is 100", () => {
		expect(MIN_INTRODUCTION_MESSAGE_LENGTH).toBe(100);
	});
});
