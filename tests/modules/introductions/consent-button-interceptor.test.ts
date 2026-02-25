import { describe, expect, it, vi } from "vitest";
import {
	type ConsentButtonInterceptorDependencies,
	createConsentButtonInterceptor,
} from "@/modules/introductions/application/use-cases/create-consent-button-interceptor";
import { BUTTON_IDS } from "@/modules/introductions/domain/button-payload";
import { asUserId } from "@/modules/kernel/domain";

function createDeps(
	overrides: Partial<ConsentButtonInterceptorDependencies> = {},
): ConsentButtonInterceptorDependencies {
	return {
		recordConsentResponse: vi.fn().mockResolvedValue({ outcome: "accepted" }),
		confirmConnection: vi.fn().mockResolvedValue({ outcome: "confirmed" }),
		recordFeedback: vi.fn().mockResolvedValue({ outcome: "recorded" }),
		getPendingInteractionStage: vi
			.fn()
			.mockResolvedValue("awaiting_candidate_response"),
		logger: {
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
			debug: vi.fn(),
		} as never,
		...overrides,
	};
}

const userId = asUserId("user-1");

describe("createConsentButtonInterceptor", () => {
	describe("consent button payloads", () => {
		it("intercepts accept button and calls recordConsentResponse", async () => {
			const deps = createDeps();
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "Yes, I'm interested",
			});

			expect(result.intercepted).toBe(true);
			if (result.intercepted) {
				expect(result.responseText).toContain("introduction");
			}
			expect(deps.recordConsentResponse).toHaveBeenCalledWith({
				candidateUserId: userId,
				response: "accept",
				responseChannel: "whatsapp",
				responseText: "Yes, I'm interested",
			});
		});

		it("intercepts decline button and calls recordConsentResponse", async () => {
			const deps = createDeps({
				recordConsentResponse: vi
					.fn()
					.mockResolvedValue({ outcome: "declined" }),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "Not right now",
			});

			expect(result.intercepted).toBe(true);
			if (result.intercepted) {
				expect(result.responseText).toContain("respect your decision");
			}
			expect(deps.recordConsentResponse).toHaveBeenCalledWith({
				candidateUserId: userId,
				response: "decline",
				responseChannel: "whatsapp",
				responseText: "Not right now",
			});
		});

		it("returns not intercepted when no pending consent attempt", async () => {
			const deps = createDeps({
				recordConsentResponse: vi
					.fn()
					.mockResolvedValue({ outcome: "not_found" }),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "Yes, I'm interested",
			});

			expect(result.intercepted).toBe(false);
		});

		it("handles already_resolved consent gracefully", async () => {
			const deps = createDeps({
				recordConsentResponse: vi
					.fn()
					.mockResolvedValue({ outcome: "already_resolved" }),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "Yes, I'm interested",
			});

			expect(result.intercepted).toBe(true);
			if (result.intercepted) {
				expect(result.responseText).toContain("already recorded");
			}
		});
	});

	describe("connection check payloads", () => {
		it("intercepts confirmed connection button", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi
					.fn()
					.mockResolvedValue("awaiting_connection_confirmation"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "Yes, we connected",
			});

			expect(result.intercepted).toBe(true);
			if (result.intercepted) {
				expect(result.responseText).toContain("connected");
			}
			expect(deps.confirmConnection).toHaveBeenCalledWith({
				userId,
				confirmed: true,
			});
		});

		it("intercepts not-yet connection button", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi
					.fn()
					.mockResolvedValue("awaiting_connection_confirmation"),
				confirmConnection: vi
					.fn()
					.mockResolvedValue({ outcome: "not_yet_recorded" }),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "Not yet",
			});

			expect(result.intercepted).toBe(true);
			if (result.intercepted) {
				expect(result.responseText).toContain("no rush");
			}
			expect(deps.confirmConnection).toHaveBeenCalledWith({
				userId,
				confirmed: false,
			});
		});

		it("returns not intercepted when no active workflow", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi
					.fn()
					.mockResolvedValue("awaiting_connection_confirmation"),
				confirmConnection: vi.fn().mockResolvedValue({ outcome: "not_found" }),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "Yes, we connected",
			});

			expect(result.intercepted).toBe(false);
		});
	});

	describe("feedback button payloads", () => {
		it("intercepts feedback button and calls recordFeedback", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi
					.fn()
					.mockResolvedValue("awaiting_feedback"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "Leave feedback",
			});

			expect(result.intercepted).toBe(true);
			if (result.intercepted) {
				expect(result.responseText).toContain("feedback");
			}
			expect(deps.recordFeedback).toHaveBeenCalledWith({
				userId,
				rating: 5,
			});
		});

		it("returns not intercepted for non-feedback messages in feedback stage", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi
					.fn()
					.mockResolvedValue("awaiting_feedback"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "Hello, how are you?",
			});

			expect(result.intercepted).toBe(false);
		});
	});

	describe("context-aware routing", () => {
		it("returns stale-button response when no pending interaction but known payload", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi.fn().mockResolvedValue("none"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "Yes, I'm interested",
			});

			expect(result.intercepted).toBe(true);
			if (result.intercepted) {
				expect(result.responseText).toContain("no longer active");
			}
			expect(deps.recordConsentResponse).not.toHaveBeenCalled();
			expect(deps.confirmConnection).not.toHaveBeenCalled();
		});

		it("does not intercept generic alternate consent payloads with no stage", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi.fn().mockResolvedValue("none"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const acceptResult = await interceptor.tryIntercept({
				userId,
				messageBody: "accept",
			});
			const declineResult = await interceptor.tryIntercept({
				userId,
				messageBody: "decline",
			});

			expect(acceptResult.intercepted).toBe(false);
			expect(declineResult.intercepted).toBe(false);
			expect(deps.recordConsentResponse).not.toHaveBeenCalled();
		});

		it("does not intercept generic alternate connection payloads with no stage", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi.fn().mockResolvedValue("none"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "confirmed",
			});

			expect(result.intercepted).toBe(false);
			expect(deps.confirmConnection).not.toHaveBeenCalled();
		});

		it("returns stale-button response for consent payload in wrong stage", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi
					.fn()
					.mockResolvedValue("awaiting_connection_confirmation"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "Yes, I'm interested",
			});

			expect(result.intercepted).toBe(true);
			if (result.intercepted) {
				expect(result.responseText).toContain("no longer active");
			}
			expect(deps.recordConsentResponse).not.toHaveBeenCalled();
		});

		it("intercepts known payload with no active stage to explain stale buttons", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi.fn().mockResolvedValue("none"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "Leave feedback",
			});

			expect(result.intercepted).toBe(true);
			if (result.intercepted) {
				expect(result.responseText).toContain("no longer active");
			}
			expect(deps.recordFeedback).not.toHaveBeenCalled();
		});

		it("does not treat generic yes/no text as stale payloads when no stage is active", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi.fn().mockResolvedValue("none"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const yesResult = await interceptor.tryIntercept({
				userId,
				messageBody: "yes",
			});
			const noResult = await interceptor.tryIntercept({
				userId,
				messageBody: "no",
			});

			expect(yesResult.intercepted).toBe(false);
			expect(noResult.intercepted).toBe(false);
			expect(deps.recordConsentResponse).not.toHaveBeenCalled();
			expect(deps.confirmConnection).not.toHaveBeenCalled();
			expect(deps.recordFeedback).not.toHaveBeenCalled();
		});

		it("returns stale-button response for connection payload in wrong stage", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi
					.fn()
					.mockResolvedValue("awaiting_candidate_response"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "Yes, we connected",
			});

			expect(result.intercepted).toBe(true);
			if (result.intercepted) {
				expect(result.responseText).toContain("no longer active");
			}
			expect(deps.confirmConnection).not.toHaveBeenCalled();
		});

		it("does not intercept generic alternate connection payload in wrong stage", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi
					.fn()
					.mockResolvedValue("awaiting_candidate_response"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "confirmed",
			});

			expect(result.intercepted).toBe(false);
			expect(deps.confirmConnection).not.toHaveBeenCalled();
		});
	});

	describe("non-button messages", () => {
		it("returns not intercepted for regular text", async () => {
			const deps = createDeps();
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "Hello, how are you?",
			});

			expect(result.intercepted).toBe(false);
			expect(deps.recordConsentResponse).not.toHaveBeenCalled();
			expect(deps.confirmConnection).not.toHaveBeenCalled();
		});

		it("returns not intercepted for random text", async () => {
			const deps = createDeps();
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: "Can you introduce me to someone?",
			});

			expect(result.intercepted).toBe(false);
		});
	});

	describe("structured button IDs", () => {
		it("routes consent accept structured ID to recordConsentResponse", async () => {
			const deps = createDeps();
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: BUTTON_IDS.consentAccept,
			});

			expect(result.intercepted).toBe(true);
			expect(deps.recordConsentResponse).toHaveBeenCalledWith({
				candidateUserId: userId,
				response: "accept",
				responseChannel: "whatsapp",
				responseText: BUTTON_IDS.consentAccept,
			});
		});

		it("routes consent decline structured ID to recordConsentResponse", async () => {
			const deps = createDeps({
				recordConsentResponse: vi
					.fn()
					.mockResolvedValue({ outcome: "declined" }),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: BUTTON_IDS.consentDeclineNo,
			});

			expect(result.intercepted).toBe(true);
			expect(deps.recordConsentResponse).toHaveBeenCalledWith({
				candidateUserId: userId,
				response: "decline",
				responseChannel: "whatsapp",
				responseText: BUTTON_IDS.consentDeclineNo,
			});
		});

		it("routes connection confirmed structured ID to confirmConnection", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi
					.fn()
					.mockResolvedValue("awaiting_connection_confirmation"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: BUTTON_IDS.connectionConfirmed,
			});

			expect(result.intercepted).toBe(true);
			expect(deps.confirmConnection).toHaveBeenCalledWith({
				userId,
				confirmed: true,
			});
		});

		it("routes connection not_yet structured ID to confirmConnection", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi
					.fn()
					.mockResolvedValue("awaiting_connection_confirmation"),
				confirmConnection: vi
					.fn()
					.mockResolvedValue({ outcome: "not_yet_recorded" }),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: BUTTON_IDS.connectionNotYet,
			});

			expect(result.intercepted).toBe(true);
			expect(deps.confirmConnection).toHaveBeenCalledWith({
				userId,
				confirmed: false,
			});
		});

		it("routes feedback structured ID to recordFeedback", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi
					.fn()
					.mockResolvedValue("awaiting_feedback"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: BUTTON_IDS.feedbackSubmit,
			});

			expect(result.intercepted).toBe(true);
			expect(deps.recordFeedback).toHaveBeenCalledWith({
				userId,
				rating: 5,
			});
		});

		it("returns stale response for consent structured ID at connection stage", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi
					.fn()
					.mockResolvedValue("awaiting_connection_confirmation"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: BUTTON_IDS.consentAccept,
			});

			expect(result.intercepted).toBe(true);
			if (result.intercepted) {
				expect(result.responseText).toContain("no longer active");
			}
			expect(deps.recordConsentResponse).not.toHaveBeenCalled();
		});

		it("returns stale response for connection structured ID at consent stage", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi
					.fn()
					.mockResolvedValue("awaiting_candidate_response"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: BUTTON_IDS.connectionConfirmed,
			});

			expect(result.intercepted).toBe(true);
			if (result.intercepted) {
				expect(result.responseText).toContain("no longer active");
			}
			expect(deps.confirmConnection).not.toHaveBeenCalled();
		});

		it("returns stale response for structured ID with no active stage", async () => {
			const deps = createDeps({
				getPendingInteractionStage: vi.fn().mockResolvedValue("none"),
			});
			const interceptor = createConsentButtonInterceptor(deps);

			const result = await interceptor.tryIntercept({
				userId,
				messageBody: BUTTON_IDS.consentAccept,
			});

			expect(result.intercepted).toBe(true);
			if (result.intercepted) {
				expect(result.responseText).toContain("no longer active");
			}
			expect(deps.recordConsentResponse).not.toHaveBeenCalled();
		});
	});
});
