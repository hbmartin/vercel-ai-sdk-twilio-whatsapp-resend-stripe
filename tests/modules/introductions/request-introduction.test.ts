import { beforeEach, describe, expect, it, vi } from "vitest";
import { asIntroductionRequestId } from "@/modules/introductions";
import { createRequestIntroduction } from "@/modules/introductions/application/use-cases/request-introduction";
import { normalizedEmailSchema } from "@/modules/kernel";
import { asUserId } from "@/modules/kernel/domain";

const senderEmail = normalizedEmailSchema.parse("intro@example.com");
const requesterUserId = asUserId("00000000-0000-0000-0000-000000000001");
const requestId = asIntroductionRequestId("request-1");

function buildDependencies(overrides = {}) {
	return {
		introductionRequestRepository: {
			countOpenRequestsByRequester: vi.fn().mockResolvedValue(0),
			create: vi.fn().mockResolvedValue({
				id: requestId,
				requesterUserId,
				originalMessages: [{ text: "hello", channel: "chat" }],
				structuredCriteria: {},
				notes: null,
				createdAt: new Date("2026-01-01T00:00:00.000Z"),
				updatedAt: new Date("2026-01-01T00:00:00.000Z"),
			}),
		},
		introductionAdminRecipientRepository: {
			listRecipients: vi.fn().mockResolvedValue([
				{
					userId: asUserId("00000000-0000-0000-0000-000000000010"),
					email: normalizedEmailSchema.parse("admin1@example.com"),
				},
				{
					userId: asUserId("00000000-0000-0000-0000-000000000011"),
					email: normalizedEmailSchema.parse("admin2@example.com"),
				},
			]),
		},
		introductionCandidateRepository: {
			getById: vi.fn().mockResolvedValue({
				id: requesterUserId,
				name: "Test Requester",
				email: "requester@example.com",
				onboardingProfile: { profile: { role: "engineer" } },
			}),
		},
		emailGateway: {
			sendEmail: vi.fn().mockResolvedValue({ id: "email-1" }),
		},
		logger: {
			debug: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
		},
		maxOpenRequests: 5,
		senderEmail,
		resolveAdminRequestUrl: vi
			.fn()
			.mockReturnValue("https://example.com/admin/requests/request-1"),
		...overrides,
	};
}

const defaultParams = {
	requesterUserId,
	originalMessages: [{ text: "hello", channel: "chat" as const }],
	structuredCriteria: {},
};

describe("createRequestIntroduction", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("returns submitted when under the open request limit", async () => {
		const deps = buildDependencies();
		const requestIntroduction = createRequestIntroduction(deps);

		const result = await requestIntroduction(defaultParams);

		expect(result).toEqual({ outcome: "submitted", requestId });
	});

	it("returns limit_reached when at the max open requests", async () => {
		const deps = buildDependencies();
		deps.introductionRequestRepository.countOpenRequestsByRequester.mockResolvedValue(
			5,
		);
		const requestIntroduction = createRequestIntroduction(deps);

		const result = await requestIntroduction(defaultParams);

		expect(result).toEqual({ outcome: "limit_reached", limit: 5 });
	});

	it("does not send emails when no admin recipients exist", async () => {
		const deps = buildDependencies();
		deps.introductionAdminRecipientRepository.listRecipients.mockResolvedValue(
			[],
		);
		const requestIntroduction = createRequestIntroduction(deps);

		await requestIntroduction(defaultParams);

		expect(deps.emailGateway.sendEmail).not.toHaveBeenCalled();
	});

	it("logs errors for failed admin notification emails", async () => {
		const deps = buildDependencies();
		deps.emailGateway.sendEmail
			.mockResolvedValueOnce({ id: "email-1" })
			.mockRejectedValueOnce(new Error("provider down"));
		const requestIntroduction = createRequestIntroduction(deps);

		const result = await requestIntroduction(defaultParams);

		expect(result).toEqual({ outcome: "submitted", requestId });
		expect(deps.logger.error).toHaveBeenCalledTimes(1);
		expect(deps.logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "introductions.admin_notification.failed",
				details: expect.objectContaining({
					requestId,
					requesterName: "Test Requester",
					requesterEmail: "requester@example.com",
					recipientEmail: normalizedEmailSchema.parse("admin2@example.com"),
					error: "Error: provider down",
				}),
			}),
		);
	});

	it("logs errors for all failed admin notification emails", async () => {
		const deps = buildDependencies();
		deps.emailGateway.sendEmail
			.mockRejectedValueOnce(new Error("timeout"))
			.mockRejectedValueOnce(new Error("provider down"));
		const requestIntroduction = createRequestIntroduction(deps);

		const result = await requestIntroduction(defaultParams);

		expect(result).toEqual({ outcome: "submitted", requestId });
		expect(deps.logger.error).toHaveBeenCalledTimes(2);
	});

	it("does not log errors when all admin emails succeed", async () => {
		const deps = buildDependencies();
		const requestIntroduction = createRequestIntroduction(deps);

		await requestIntroduction(defaultParams);

		expect(deps.logger.error).not.toHaveBeenCalled();
	});
});
