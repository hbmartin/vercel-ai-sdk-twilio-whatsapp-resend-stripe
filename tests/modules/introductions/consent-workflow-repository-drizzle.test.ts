import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createConsentAttemptRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/consent-attempt-repository-drizzle";
import { createConsentWorkflowRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/consent-workflow-repository-drizzle";
import { createIntroductionRequestRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/introduction-request-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";
import { createUser } from "@/tests/support/test-data-builders";

describe("createConsentWorkflowRepositoryDrizzle", () => {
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

	async function createWorkflowFixture() {
		const introductionRequestRepository =
			createIntroductionRequestRepositoryDrizzle({
				db: db.db,
			});
		const workflowRepository = createConsentWorkflowRepositoryDrizzle({
			db: db.db,
		});

		const requester = await createUser(db);
		const admin = await createUser(db);
		const request = await introductionRequestRepository.create({
			requesterUserId: requester.id,
			originalMessages: [{ text: "feedback fixture", channel: "chat" }],
			structuredCriteria: {},
		});
		const workflow = await workflowRepository.create({
			introductionRequestId: request.id,
			createdByAdminId: admin.id,
		});

		return { workflowId: workflow.id };
	}

	it("preserves requester first feedback submission timestamp across resubmissions", async () => {
		const { workflowId } = await createWorkflowFixture();
		const firstNow = new Date("2026-02-24T17:00:00Z");
		const secondNow = new Date("2026-02-24T18:00:00Z");

		const firstRepository = createConsentWorkflowRepositoryDrizzle({
			db: db.db,
			clock: { now: () => firstNow },
		});
		await firstRepository.updateParticipantFeedback({
			workflowId,
			role: "requester",
			status: "submitted",
			rating: 5,
			text: "Great intro",
		});

		const secondRepository = createConsentWorkflowRepositoryDrizzle({
			db: db.db,
			clock: { now: () => secondNow },
		});
		await secondRepository.updateParticipantFeedback({
			workflowId,
			role: "requester",
			status: "submitted",
			rating: 4,
			text: "Updated feedback",
		});

		const workflow = await secondRepository.getById({ workflowId });
		expect(workflow?.requesterFeedbackSubmittedAt?.toISOString()).toBe(
			firstNow.toISOString(),
		);
		expect(workflow?.requesterFeedbackRating).toBe(4);
		expect(workflow?.requesterFeedbackText).toBe("Updated feedback");
	});

	it("does not set target submitted timestamp when feedback remains pending", async () => {
		const { workflowId } = await createWorkflowFixture();
		const now = new Date("2026-02-24T17:00:00Z");
		const repository = createConsentWorkflowRepositoryDrizzle({
			db: db.db,
			clock: { now: () => now },
		});

		await repository.updateParticipantFeedback({
			workflowId,
			role: "target",
			status: "pending",
		});

		const workflow = await repository.getById({ workflowId });
		expect(workflow?.targetFeedbackSubmittedAt).toBeUndefined();
		expect(workflow?.targetFeedbackStatus).toBe("pending");
	});

	it("ignores candidate attempts that are not the workflow activeAttemptId", async () => {
		const introductionRequestRepository =
			createIntroductionRequestRepositoryDrizzle({
				db: db.db,
			});
		const consentWorkflowRepository = createConsentWorkflowRepositoryDrizzle({
			db: db.db,
		});
		const consentAttemptRepository = createConsentAttemptRepositoryDrizzle({
			db: db.db,
		});

		const candidateUser = await createUser(db);
		const otherCandidateUser = await createUser(db);
		const requesterUser = await createUser(db);
		const otherRequesterUser = await createUser(db);
		const adminUser = await createUser(db);

		const staleRequest = await introductionRequestRepository.create({
			requesterUserId: requesterUser.id,
			originalMessages: [{ text: "stale workflow", channel: "chat" }],
			structuredCriteria: {},
		});
		const staleWorkflow = await consentWorkflowRepository.create({
			introductionRequestId: staleRequest.id,
			createdByAdminId: adminUser.id,
		});
		const staleAttempts = await consentAttemptRepository.createBatch({
			attempts: [
				{
					workflowId: staleWorkflow.id,
					candidateUserId: candidateUser.id,
					position: 1,
				},
				{
					workflowId: staleWorkflow.id,
					candidateUserId: otherCandidateUser.id,
					position: 2,
				},
			],
		});
		const staleActiveAttempt = staleAttempts.find(
			(attempt) => attempt.candidateUserId === otherCandidateUser.id,
		);
		expect(staleActiveAttempt).toBeDefined();
		if (staleActiveAttempt === undefined) {
			return;
		}
		await consentWorkflowRepository.updateStatus({
			workflowId: staleWorkflow.id,
			status: "awaiting_candidate_response",
			fields: { activeAttemptId: staleActiveAttempt.id },
		});

		const activeRequest = await introductionRequestRepository.create({
			requesterUserId: otherRequesterUser.id,
			originalMessages: [{ text: "active workflow", channel: "chat" }],
			structuredCriteria: {},
		});
		const activeWorkflow = await consentWorkflowRepository.create({
			introductionRequestId: activeRequest.id,
			createdByAdminId: adminUser.id,
		});
		const activeAttempts = await consentAttemptRepository.createBatch({
			attempts: [
				{
					workflowId: activeWorkflow.id,
					candidateUserId: candidateUser.id,
					position: 1,
				},
			],
		});
		const activeAttempt = activeAttempts[0];
		expect(activeAttempt).toBeDefined();
		if (activeAttempt === undefined) {
			return;
		}
		await consentWorkflowRepository.updateStatus({
			workflowId: activeWorkflow.id,
			status: "awaiting_candidate_response",
			fields: { activeAttemptId: activeAttempt.id },
		});

		const workflow = await consentWorkflowRepository.getActiveForUser({
			userId: candidateUser.id,
		});

		expect(workflow?.id).toBe(activeWorkflow.id);
		expect(workflow?.activeAttemptId).toBe(activeAttempt.id);
	});
});
