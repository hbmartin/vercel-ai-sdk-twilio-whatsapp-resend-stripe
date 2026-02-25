import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createConsentAttemptRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/consent-attempt-repository-drizzle";
import { createConsentWorkflowRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/consent-workflow-repository-drizzle";
import { createIntroductionRequestRepositoryDrizzle } from "@/modules/introductions/infrastructure/drizzle/introduction-request-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";
import { createUser } from "@/tests/support/test-data-builders";

describe("consent workflow repository (drizzle integration)", () => {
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

	it("prioritizes candidate-side active workflow for mixed-role users", async () => {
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

		const mixedRoleUser = await createUser(db);
		const otherRequester = await createUser(db);
		const adminUser = await createUser(db);

		const requesterOwnedRequest = await introductionRequestRepository.create({
			requesterUserId: mixedRoleUser.id,
			originalMessages: [{ text: "requester flow", channel: "chat" }],
			structuredCriteria: {},
		});
		await consentWorkflowRepository.create({
			introductionRequestId: requesterOwnedRequest.id,
			createdByAdminId: adminUser.id,
		});

		const candidateSideRequest = await introductionRequestRepository.create({
			requesterUserId: otherRequester.id,
			originalMessages: [{ text: "candidate flow", channel: "chat" }],
			structuredCriteria: {},
		});
		const candidateWorkflow = await consentWorkflowRepository.create({
			introductionRequestId: candidateSideRequest.id,
			createdByAdminId: adminUser.id,
		});

		const attempts = await consentAttemptRepository.createBatch({
			attempts: [
				{
					workflowId: candidateWorkflow.id,
					candidateUserId: mixedRoleUser.id,
					position: 1,
				},
			],
		});
		expect(attempts).toHaveLength(1);
		const candidateAttempt = attempts[0];
		if (candidateAttempt === undefined) {
			return;
		}

		await consentWorkflowRepository.updateStatus({
			workflowId: candidateWorkflow.id,
			status: "awaiting_candidate_response",
			fields: { activeAttemptId: candidateAttempt.id },
		});

		const workflow = await consentWorkflowRepository.getActiveForUser({
			userId: mixedRoleUser.id,
		});

		expect(workflow?.id).toBe(candidateWorkflow.id);
		expect(workflow?.status).toBe("awaiting_candidate_response");
	});

	it("returns requester-side workflow when no candidate workflow exists", async () => {
		const introductionRequestRepository =
			createIntroductionRequestRepositoryDrizzle({
				db: db.db,
			});
		const consentWorkflowRepository = createConsentWorkflowRepositoryDrizzle({
			db: db.db,
		});

		const requesterUser = await createUser(db);
		const adminUser = await createUser(db);

		const request = await introductionRequestRepository.create({
			requesterUserId: requesterUser.id,
			originalMessages: [{ text: "requester only", channel: "chat" }],
			structuredCriteria: {},
		});
		const requesterWorkflow = await consentWorkflowRepository.create({
			introductionRequestId: request.id,
			createdByAdminId: adminUser.id,
		});

		const workflow = await consentWorkflowRepository.getActiveForUser({
			userId: requesterUser.id,
		});

		expect(workflow?.id).toBe(requesterWorkflow.id);
	});
});
