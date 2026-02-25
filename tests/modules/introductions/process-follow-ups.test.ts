import { describe, expect, it, vi } from "vitest";
import {
	createProcessFollowUps,
	type ProcessFollowUpsDependencies,
} from "@/modules/introductions/application/use-cases/process-follow-ups";
import {
	asConsentAttemptId,
	asConsentWorkflowId,
	asIntroductionRequestId,
} from "@/modules/introductions/domain";
import { asUserId, DatabaseError } from "@/modules/kernel/domain";

const NOW = new Date("2026-02-22T20:00:00Z");

function createDeps(
	overrides: Partial<ProcessFollowUpsDependencies> = {},
): ProcessFollowUpsDependencies {
	return {
		consentWorkflowRepository: {
			create: vi.fn(),
			getById: vi.fn(),
			getActiveForRequest: vi.fn(),
			getActiveForUser: vi.fn(),
			updateStatus: vi.fn(),
			updateParticipantFeedback: vi.fn(),
			updateConnectionConfirmation: vi.fn(),
			listDueForFollowUp: vi.fn().mockResolvedValue([]),
			listForAdmin: vi.fn(),
		},
		consentAttemptRepository: {
			createBatch: vi.fn(),
			getById: vi.fn(),
			getActiveForWorkflow: vi.fn(),
			getPendingForUser: vi.fn(),
			updateStatus: vi.fn(),
			countRecentForRecipient: vi.fn(),
			listByWorkflowId: vi.fn().mockResolvedValue([]),
			getNextQueued: vi.fn(),
			listExpiredWhatsApp: vi.fn().mockResolvedValue([]),
		},
		followUpTaskRepository: {
			create: vi.fn(),
			createBatch: vi.fn(),
			listDue: vi.fn(),
			complete: vi.fn(),
			skip: vi.fn(),
			listByWorkflowId: vi.fn(),
			getForParticipant: vi.fn(),
		},
		introductionRequestRepository: {
			create: vi.fn(),
			countOpenRequestsByRequester: vi.fn(),
			list: vi.fn(),
			getDetail: vi.fn().mockResolvedValue(null),
		},
		templateConfigurationRepository: {
			getByActionKey: vi.fn().mockResolvedValue(undefined),
			upsert: vi.fn(),
		},
		requestConsentFromCandidate: vi.fn(),
		sendFollowUpMessage: vi.fn(),
		logger: {
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
			debug: vi.fn(),
		} as never,
		clock: { now: () => NOW },
		...overrides,
	};
}

describe("processFollowUps", () => {
	it("returns zero counts when nothing is due", async () => {
		const deps = createDeps();
		const fn = createProcessFollowUps(deps);

		const result = await fn();

		expect(result).toEqual({
			processedCount: 0,
			expiredWhatsAppCount: 0,
		});
	});

	it("escalates expired WhatsApp attempts to email fallback", async () => {
		const deps = createDeps({
			consentAttemptRepository: {
				...createDeps().consentAttemptRepository,
				listExpiredWhatsApp: vi.fn().mockResolvedValue([
					{
						id: asConsentAttemptId("att-1"),
						workflowId: asConsentWorkflowId("wf-1"),
						candidateUserId: asUserId("user-1"),
						position: 1,
						status: "requested_whatsapp",
						attemptVersion: 2,
						followUpAttemptCount: 0,
						createdAt: new Date(),
						updatedAt: new Date(),
					},
				]),
			},
		});
		const fn = createProcessFollowUps(deps);

		const result = await fn();

		expect(result.expiredWhatsAppCount).toBe(1);
		expect(deps.consentAttemptRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({
				attemptId: "att-1",
				status: "requested_email_fallback",
				expectedVersion: 2,
				fields: expect.objectContaining({
					fallbackRequestedAt: NOW,
				}),
			}),
		);
	});

	it("aligns next follow-up to Pacific send window when interval lands at night", async () => {
		const latePacificNow = new Date("2026-02-23T07:00:00Z"); // 11:00 PM Pacific
		const workflowRecord = {
			id: asConsentWorkflowId("wf-1"),
			introductionRequestId: asIntroductionRequestId("req-1"),
			status: "awaiting_candidate_response" as const,
			activeAttemptId: undefined,
			followUpAttemptCount: 0,
			introductionId: undefined,
			requesterConnectionConfirmed: undefined,
			targetConnectionConfirmed: undefined,
			requesterFeedbackStatus: "pending" as const,
			requesterFeedbackRating: undefined,
			requesterFeedbackText: undefined,
			requesterFeedbackSubmittedAt: undefined,
			targetFeedbackStatus: "pending" as const,
			targetFeedbackRating: undefined,
			targetFeedbackText: undefined,
			targetFeedbackSubmittedAt: undefined,
			nextFollowUpAt: undefined,
			exhaustedAt: undefined,
			createdByAdminId: undefined,
			createdAt: new Date(),
			updatedAt: new Date(),
		};

		const deps = createDeps({
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				listDueForFollowUp: vi.fn().mockResolvedValue([workflowRecord]),
				getById: vi.fn().mockResolvedValue(workflowRecord),
			},
			clock: { now: () => latePacificNow },
		});

		await createProcessFollowUps(deps)();

		expect(deps.consentWorkflowRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({
				workflowId: "wf-1",
				fields: expect.objectContaining({
					nextFollowUpAt: new Date("2026-02-26T17:00:00Z"),
				}),
			}),
		);
	});

	it("processes due workflows and increments follow-up count", async () => {
		const workflowRecord = {
			id: asConsentWorkflowId("wf-1"),
			introductionRequestId: asIntroductionRequestId("req-1"),
			status: "awaiting_candidate_response" as const,
			activeAttemptId: undefined,
			followUpAttemptCount: 0,
			introductionId: undefined,
			requesterConnectionConfirmed: undefined,
			targetConnectionConfirmed: undefined,
			requesterFeedbackStatus: "pending" as const,
			requesterFeedbackRating: undefined,
			requesterFeedbackText: undefined,
			requesterFeedbackSubmittedAt: undefined,
			targetFeedbackStatus: "pending" as const,
			targetFeedbackRating: undefined,
			targetFeedbackText: undefined,
			targetFeedbackSubmittedAt: undefined,
			nextFollowUpAt: undefined,
			exhaustedAt: undefined,
			createdByAdminId: undefined,
			createdAt: new Date(),
			updatedAt: new Date(),
		};
		const deps = createDeps({
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				listDueForFollowUp: vi.fn().mockResolvedValue([workflowRecord]),
				getById: vi.fn().mockResolvedValue(workflowRecord),
			},
		});
		const fn = createProcessFollowUps(deps);

		const result = await fn();

		expect(result.processedCount).toBe(1);
		expect(deps.consentWorkflowRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({
				workflowId: "wf-1",
				status: "awaiting_candidate_response",
				fields: expect.objectContaining({
					followUpAttemptCount: 1,
					nextFollowUpAt: expect.any(Date),
				}),
			}),
		);
	});

	it("closes workflow when max follow-up attempts exceeded", async () => {
		const deps = createDeps({
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				listDueForFollowUp: vi.fn().mockResolvedValue([
					{
						id: asConsentWorkflowId("wf-1"),
						introductionRequestId: asIntroductionRequestId("req-1"),
						status: "awaiting_feedback",
						activeAttemptId: undefined,
						followUpAttemptCount: 3,
						createdAt: new Date(),
						updatedAt: new Date(),
					},
				]),
			},
		});
		const fn = createProcessFollowUps(deps);

		const result = await fn();

		expect(result.processedCount).toBe(1);
		expect(deps.consentWorkflowRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({
				workflowId: "wf-1",
				status: "closed_feedback_incomplete",
				fields: expect.objectContaining({
					exhaustedAt: NOW,
				}),
			}),
		);
	});

	it("sends consent request when workflow is queue_pending with activeAttemptId", async () => {
		const workflowRecord = {
			id: asConsentWorkflowId("wf-1"),
			introductionRequestId: asIntroductionRequestId("req-1"),
			status: "queue_pending" as const,
			activeAttemptId: asConsentAttemptId("att-1"),
			followUpAttemptCount: 0,
			introductionId: undefined,
			requesterConnectionConfirmed: undefined,
			targetConnectionConfirmed: undefined,
			requesterFeedbackStatus: "pending" as const,
			requesterFeedbackRating: undefined,
			requesterFeedbackText: undefined,
			requesterFeedbackSubmittedAt: undefined,
			targetFeedbackStatus: "pending" as const,
			targetFeedbackRating: undefined,
			targetFeedbackText: undefined,
			targetFeedbackSubmittedAt: undefined,
			nextFollowUpAt: undefined,
			exhaustedAt: undefined,
			createdByAdminId: undefined,
			createdAt: new Date(),
			updatedAt: new Date(),
		};
		const deps = createDeps({
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				listDueForFollowUp: vi.fn().mockResolvedValue([workflowRecord]),
				getById: vi.fn().mockResolvedValue(workflowRecord),
			},
		});
		const fn = createProcessFollowUps(deps);

		await fn();

		expect(deps.requestConsentFromCandidate).toHaveBeenCalledWith({
			attemptId: "att-1",
		});
	});

	it("skips update when workflow becomes terminal after re-fetch", async () => {
		const deps = createDeps({
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				listDueForFollowUp: vi.fn().mockResolvedValue([
					{
						id: asConsentWorkflowId("wf-1"),
						introductionRequestId: asIntroductionRequestId("req-1"),
						status: "awaiting_candidate_response",
						activeAttemptId: undefined,
						followUpAttemptCount: 0,
						createdAt: new Date(),
						updatedAt: new Date(),
					},
				]),
				getById: vi.fn().mockResolvedValue({
					id: asConsentWorkflowId("wf-1"),
					status: "feedback_received",
					followUpAttemptCount: 0,
				}),
			},
		});
		const fn = createProcessFollowUps(deps);

		await fn();

		expect(deps.consentWorkflowRepository.updateStatus).not.toHaveBeenCalled();
	});

	it("continues processing remaining workflows when one workflow throws", async () => {
		const firstWorkflow = {
			id: asConsentWorkflowId("wf-1"),
			introductionRequestId: asIntroductionRequestId("req-1"),
			status: "awaiting_candidate_response" as const,
			activeAttemptId: undefined,
			followUpAttemptCount: 0,
			createdAt: new Date(),
			updatedAt: new Date(),
		};
		const secondWorkflow = {
			id: asConsentWorkflowId("wf-2"),
			introductionRequestId: asIntroductionRequestId("req-2"),
			status: "awaiting_candidate_response" as const,
			activeAttemptId: undefined,
			followUpAttemptCount: 0,
			createdAt: new Date(),
			updatedAt: new Date(),
		};
		const deps = createDeps({
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				listDueForFollowUp: vi
					.fn()
					.mockResolvedValue([firstWorkflow, secondWorkflow]),
				getById: vi
					.fn()
					.mockRejectedValueOnce(
						new DatabaseError({
							operation: "load workflow",
							cause: "db down",
						}),
					)
					.mockResolvedValueOnce(secondWorkflow),
			},
		});
		const fn = createProcessFollowUps(deps);

		const result = await fn();

		expect(result.processedCount).toBe(1);
		expect(deps.logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "process_follow_ups.workflow_processing_failed",
				details: { workflowId: "wf-1" },
			}),
		);
		expect(deps.consentWorkflowRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({ workflowId: "wf-2" }),
		);
	});

	it("processes due workflows sequentially", async () => {
		let resolveFirstWorkflow: ((value: unknown) => void) | undefined;
		const firstWorkflowDone = new Promise((resolve) => {
			resolveFirstWorkflow = resolve;
		});

		const firstWorkflow = {
			id: asConsentWorkflowId("wf-1"),
			introductionRequestId: asIntroductionRequestId("req-1"),
			status: "awaiting_candidate_response" as const,
			activeAttemptId: undefined,
			followUpAttemptCount: 0,
			createdAt: new Date(),
			updatedAt: new Date(),
		};
		const secondWorkflow = {
			id: asConsentWorkflowId("wf-2"),
			introductionRequestId: asIntroductionRequestId("req-2"),
			status: "awaiting_candidate_response" as const,
			activeAttemptId: undefined,
			followUpAttemptCount: 0,
			createdAt: new Date(),
			updatedAt: new Date(),
		};

		const deps = createDeps({
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				listDueForFollowUp: vi
					.fn()
					.mockResolvedValue([firstWorkflow, secondWorkflow]),
				getById: vi
					.fn()
					.mockImplementationOnce(async () => {
						await firstWorkflowDone;
						return firstWorkflow;
					})
					.mockResolvedValueOnce(secondWorkflow),
			},
		});

		const fn = createProcessFollowUps(deps);
		const runPromise = fn();

		await vi.waitFor(() => {
			expect(deps.consentWorkflowRepository.getById).toHaveBeenCalledTimes(1);
		});

		resolveFirstWorkflow?.(undefined);
		const result = await runPromise;

		expect(result.processedCount).toBe(2);
		expect(deps.consentWorkflowRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({ workflowId: "wf-1" }),
		);
		expect(deps.consentWorkflowRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({ workflowId: "wf-2" }),
		);
	});

	it("dispatches connection check follow-up with template and task creation", async () => {
		const workflowRecord = {
			id: asConsentWorkflowId("wf-1"),
			introductionRequestId: asIntroductionRequestId("req-1"),
			status: "awaiting_connection_confirmation" as const,
			activeAttemptId: asConsentAttemptId("att-1"),
			followUpAttemptCount: 0,
			createdAt: new Date(),
			updatedAt: new Date(),
		};
		const deps = createDeps({
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				listDueForFollowUp: vi.fn().mockResolvedValue([workflowRecord]),
				getById: vi.fn().mockResolvedValue(workflowRecord),
			},
			introductionRequestRepository: {
				...createDeps().introductionRequestRepository,
				getDetail: vi.fn().mockResolvedValue({
					request: {
						requesterUserId: asUserId("requester-1"),
					},
				}),
			},
			consentAttemptRepository: {
				...createDeps().consentAttemptRepository,
				listByWorkflowId: vi.fn().mockResolvedValue([
					{
						candidateUserId: asUserId("candidate-1"),
						status: "consented",
					},
				]),
			},
			templateConfigurationRepository: {
				getByActionKey: vi.fn().mockResolvedValue({
					actionKey: "connection_check",
					contentSid: "HX_connection_check_sid",
				}),
				upsert: vi.fn(),
			},
			sendFollowUpMessage: vi.fn().mockResolvedValue(undefined),
		});
		const fn = createProcessFollowUps(deps);

		await fn();

		expect(deps.followUpTaskRepository.createBatch).toHaveBeenCalledWith({
			tasks: expect.arrayContaining([
				expect.objectContaining({
					workflowId: "wf-1",
					participantRole: "requester",
					taskType: "connection_check",
				}),
				expect.objectContaining({
					workflowId: "wf-1",
					participantRole: "target",
					taskType: "connection_check",
				}),
			]),
		});
		expect(deps.sendFollowUpMessage).toHaveBeenCalledTimes(2);
		expect(deps.sendFollowUpMessage).toHaveBeenCalledWith({
			userId: asUserId("requester-1"),
			contentSid: "HX_connection_check_sid",
		});
	});

	it("dispatches feedback follow-up with template and task creation", async () => {
		const workflowRecord = {
			id: asConsentWorkflowId("wf-1"),
			introductionRequestId: asIntroductionRequestId("req-1"),
			status: "awaiting_feedback" as const,
			activeAttemptId: asConsentAttemptId("att-1"),
			followUpAttemptCount: 0,
			createdAt: new Date(),
			updatedAt: new Date(),
		};
		const deps = createDeps({
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				listDueForFollowUp: vi.fn().mockResolvedValue([workflowRecord]),
				getById: vi.fn().mockResolvedValue(workflowRecord),
			},
			introductionRequestRepository: {
				...createDeps().introductionRequestRepository,
				getDetail: vi.fn().mockResolvedValue({
					request: {
						requesterUserId: asUserId("requester-1"),
					},
				}),
			},
			consentAttemptRepository: {
				...createDeps().consentAttemptRepository,
				listByWorkflowId: vi.fn().mockResolvedValue([
					{
						candidateUserId: asUserId("candidate-1"),
						status: "consented",
					},
				]),
			},
			templateConfigurationRepository: {
				getByActionKey: vi.fn().mockResolvedValue({
					actionKey: "feedback_request",
					contentSid: "HX_feedback_request_sid",
				}),
				upsert: vi.fn(),
			},
			sendFollowUpMessage: vi.fn().mockResolvedValue(undefined),
		});
		const fn = createProcessFollowUps(deps);

		await fn();

		expect(deps.followUpTaskRepository.createBatch).toHaveBeenCalledWith({
			tasks: expect.arrayContaining([
				expect.objectContaining({
					taskType: "feedback_request",
					participantRole: "requester",
				}),
				expect.objectContaining({
					taskType: "feedback_request",
					participantRole: "target",
				}),
			]),
		});
		expect(deps.sendFollowUpMessage).toHaveBeenCalledTimes(2);
	});

	it("closes awaiting_candidate_response as closed_no_response when max attempts exceeded", async () => {
		const deps = createDeps({
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				listDueForFollowUp: vi.fn().mockResolvedValue([
					{
						id: asConsentWorkflowId("wf-1"),
						introductionRequestId: asIntroductionRequestId("req-1"),
						status: "awaiting_candidate_response",
						activeAttemptId: undefined,
						followUpAttemptCount: 3,
						createdAt: new Date(),
						updatedAt: new Date(),
					},
				]),
			},
		});
		const fn = createProcessFollowUps(deps);

		await fn();

		expect(deps.consentWorkflowRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({
				workflowId: "wf-1",
				status: "closed_no_response",
			}),
		);
	});

	it("logs when multiple consented attempts are present and uses the first", async () => {
		const workflowRecord = {
			id: asConsentWorkflowId("wf-1"),
			introductionRequestId: asIntroductionRequestId("req-1"),
			status: "awaiting_connection_confirmation" as const,
			activeAttemptId: asConsentAttemptId("att-1"),
			followUpAttemptCount: 0,
			createdAt: new Date(),
			updatedAt: new Date(),
		};
		const deps = createDeps({
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				listDueForFollowUp: vi.fn().mockResolvedValue([workflowRecord]),
				getById: vi.fn().mockResolvedValue(workflowRecord),
			},
			introductionRequestRepository: {
				...createDeps().introductionRequestRepository,
				getDetail: vi.fn().mockResolvedValue({
					request: {
						requesterUserId: asUserId("requester-1"),
					},
				}),
			},
			consentAttemptRepository: {
				...createDeps().consentAttemptRepository,
				listByWorkflowId: vi.fn().mockResolvedValue([
					{
						id: asConsentAttemptId("att-1"),
						candidateUserId: asUserId("candidate-1"),
						status: "consented",
					},
					{
						id: asConsentAttemptId("att-2"),
						candidateUserId: asUserId("candidate-2"),
						status: "consented",
					},
				]),
			},
			templateConfigurationRepository: {
				getByActionKey: vi.fn().mockResolvedValue({
					actionKey: "connection_check",
					contentSid: "HX_connection_check_sid",
				}),
				upsert: vi.fn(),
			},
			sendFollowUpMessage: vi.fn().mockResolvedValue(undefined),
		});

		await createProcessFollowUps(deps)();

		expect(deps.logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "process_follow_ups.multiple_consented_attempts_found",
				details: {
					workflowId: "wf-1",
					consentedAttemptIds: ["att-1", "att-2"],
				},
			}),
		);
		expect(deps.sendFollowUpMessage).toHaveBeenCalledWith({
			userId: asUserId("candidate-1"),
			contentSid: "HX_connection_check_sid",
		});
		expect(deps.sendFollowUpMessage).not.toHaveBeenCalledWith({
			userId: asUserId("candidate-2"),
			contentSid: "HX_connection_check_sid",
		});
	});

	it("logs participant delivery failure and does not fail workflow processing", async () => {
		const workflowRecord = {
			id: asConsentWorkflowId("wf-1"),
			introductionRequestId: asIntroductionRequestId("req-1"),
			status: "awaiting_connection_confirmation" as const,
			activeAttemptId: asConsentAttemptId("att-1"),
			followUpAttemptCount: 0,
			createdAt: new Date(),
			updatedAt: new Date(),
		};
		const deps = createDeps({
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				listDueForFollowUp: vi.fn().mockResolvedValue([workflowRecord]),
				getById: vi.fn().mockResolvedValue(workflowRecord),
			},
			introductionRequestRepository: {
				...createDeps().introductionRequestRepository,
				getDetail: vi.fn().mockResolvedValue({
					request: {
						requesterUserId: asUserId("requester-1"),
					},
				}),
			},
			consentAttemptRepository: {
				...createDeps().consentAttemptRepository,
				listByWorkflowId: vi.fn().mockResolvedValue([
					{
						id: asConsentAttemptId("att-1"),
						candidateUserId: asUserId("candidate-1"),
						status: "consented",
					},
				]),
			},
			templateConfigurationRepository: {
				getByActionKey: vi.fn().mockResolvedValue({
					actionKey: "connection_check",
					contentSid: "HX_connection_check_sid",
				}),
				upsert: vi.fn(),
			},
			sendFollowUpMessage: vi
				.fn()
				.mockResolvedValueOnce(undefined)
				.mockRejectedValueOnce(
					new DatabaseError({ operation: "send", cause: "twilio down" }),
				),
		});

		const result = await createProcessFollowUps(deps)();

		expect(result.processedCount).toBe(1);
		expect(deps.logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "process_follow_ups.connection_check.message_send_failed",
				details: expect.objectContaining({
					workflowId: "wf-1",
					userId: "candidate-1",
				}),
			}),
		);
		expect(deps.logger.error).not.toHaveBeenCalledWith(
			expect.objectContaining({
				event: "process_follow_ups.workflow_processing_failed",
			}),
		);
	});
});
