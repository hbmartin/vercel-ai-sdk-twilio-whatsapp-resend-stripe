import { describe, expect, it, vi } from "vitest";
import {
	createSendIntroductionFromWorkflow,
	type SendIntroductionFromWorkflowDependencies,
} from "@/modules/introductions/application/use-cases/send-introduction-from-workflow";
import {
	asConsentAttemptId,
	asConsentWorkflowId,
	asIntroductionRequestId,
} from "@/modules/introductions/domain";
import { asUserId } from "@/modules/kernel/domain";

const NOW = new Date("2026-02-22T20:00:00Z");

function createDeps(
	overrides: Partial<SendIntroductionFromWorkflowDependencies> = {},
): SendIntroductionFromWorkflowDependencies {
	return {
		consentWorkflowRepository: {
			create: vi.fn(),
			getById: vi.fn().mockResolvedValue({
				id: asConsentWorkflowId("wf-1"),
				introductionRequestId: asIntroductionRequestId("req-1"),
				createdByAdminId: asUserId("admin-1"),
			}),
			getActiveForRequest: vi.fn(),
			getActiveForUser: vi.fn(),
			updateStatus: vi.fn(),
			updateParticipantFeedback: vi.fn(),
			updateConnectionConfirmation: vi.fn(),
			listDueForFollowUp: vi.fn(),
			listForAdmin: vi.fn(),
		},
		consentAttemptRepository: {
			createBatch: vi.fn(),
			getById: vi.fn().mockResolvedValue({
				id: asConsentAttemptId("att-1"),
				candidateUserId: asUserId("candidate-1"),
				aiIntro: "ai",
				editedIntro: "edited",
			}),
			getActiveForWorkflow: vi.fn(),
			getPendingForUser: vi.fn(),
			updateStatus: vi.fn(),
			countRecentForRecipient: vi.fn(),
			listByWorkflowId: vi.fn(),
			getNextQueued: vi.fn(),
			listExpiredWhatsApp: vi.fn(),
		},
		introductionRequestRepository: {
			create: vi.fn(),
			countOpenRequestsByRequester: vi.fn(),
			list: vi.fn(),
			getDetail: vi.fn().mockResolvedValue({
				request: {
					id: asIntroductionRequestId("req-1"),
					requesterUserId: asUserId("requester-1"),
				},
			}),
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
		sendIntroduction: vi.fn().mockResolvedValue({
			outcome: "sent",
			requesterName: "Requester",
			candidateName: "Candidate",
		}),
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

describe("createSendIntroductionFromWorkflow", () => {
	it("schedules checks even when introduction email delivery fails", async () => {
		const deps = createDeps({
			sendIntroduction: vi.fn().mockResolvedValue({
				outcome: "email_failed",
				requesterName: "Requester",
				candidateName: "Candidate",
			}),
		});
		const sendIntroductionFromWorkflow =
			createSendIntroductionFromWorkflow(deps);

		await sendIntroductionFromWorkflow({
			workflowId: asConsentWorkflowId("wf-1"),
			attemptId: asConsentAttemptId("att-1"),
		});

		expect(deps.consentWorkflowRepository.updateStatus).toHaveBeenCalledWith({
			workflowId: "wf-1",
			status: "intro_sent",
		});
		expect(deps.followUpTaskRepository.createBatch).toHaveBeenCalled();
		expect(deps.logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "consent_workflow.send_intro.email_failed",
			}),
		);
	});

	it("does not schedule checks when outcome is conflict", async () => {
		const deps = createDeps({
			sendIntroduction: vi.fn().mockResolvedValue({
				outcome: "conflict",
				introducedAt: NOW,
			}),
		});
		const sendIntroductionFromWorkflow =
			createSendIntroductionFromWorkflow(deps);

		await sendIntroductionFromWorkflow({
			workflowId: asConsentWorkflowId("wf-1"),
			attemptId: asConsentAttemptId("att-1"),
		});

		expect(deps.followUpTaskRepository.createBatch).not.toHaveBeenCalled();
		expect(deps.consentWorkflowRepository.updateStatus).not.toHaveBeenCalled();
	});
});
