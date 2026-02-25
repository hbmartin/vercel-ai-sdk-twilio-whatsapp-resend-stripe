import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	asIntroductionRequestId,
	IntroductionCandidateNotFoundError,
	IntroductionInvalidPairError,
	IntroductionMessageTooShortError,
	IntroductionRequestNotFoundError,
} from "@/modules/introductions";
import { createSendIntroduction } from "@/modules/introductions/application/use-cases/send-introduction";
import { parseUserRecord } from "@/modules/users/domain";

function buildUser(params: {
	id: string;
	name: string;
	email: string;
	phone: string;
}) {
	return parseUserRecord({
		id: params.id,
		name: params.name,
		email: params.email,
		phone: params.phone,
		kind: "internal",
		status: "active",
	});
}

describe("createSendIntroduction", () => {
	const requester = buildUser({
		id: "00000000-0000-0000-0000-000000000001",
		name: "Requester",
		email: "requester@example.com",
		phone: "+13105550001",
	});
	const candidate = buildUser({
		id: "00000000-0000-0000-0000-000000000002",
		name: "Candidate",
		email: "candidate@example.com",
		phone: "+13105550002",
	});

	const introductionRequestRepository = {
		getDetail: vi.fn(),
	} as const;
	const introductionCandidateRepository = {
		getById: vi.fn(),
	} as const;
	const introductionRepository = {
		reserve: vi.fn(),
		getByPair: vi.fn(),
		updateEmailIds: vi.fn(),
		updateIntroText: vi.fn(),
	} as const;
	const emailGateway = {
		sendEmail: vi.fn(),
	} as const;
	const notificationGateway = {
		sendAdminAlert: vi.fn(),
	} as const;

	beforeEach(() => {
		vi.clearAllMocks();
		introductionRequestRepository.getDetail.mockResolvedValue({
			request: {
				id: asIntroductionRequestId("request-1"),
				requesterUserId: requester.id,
				originalMessages: [{ text: "intro", channel: "chat" }],
				structuredCriteria: {},
				notes: null,
				createdAt: new Date("2026-01-01T00:00:00.000Z"),
				updatedAt: new Date("2026-01-01T00:00:00.000Z"),
			},
			requester,
			introsMade: 0,
		});
		introductionCandidateRepository.getById.mockResolvedValue(candidate);
		introductionRepository.getByPair.mockResolvedValue(null);
	});

	it("rejects edited intro shorter than 100 chars", async () => {
		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
		});

		await expect(
			sendIntroduction({
				requestId: asIntroductionRequestId("request-1"),
				selectedUserId: candidate.id,
				createdByAdminId: requester.id,
				aiIntro: "",
				editedIntro: "too short",
			}),
		).rejects.toBeInstanceOf(IntroductionMessageTooShortError);
	});

	it("returns conflict and skips email sends when reserve collides", async () => {
		introductionRepository.reserve.mockResolvedValue({
			outcome: "conflict",
			introducedAt: new Date("2026-01-02T00:00:00.000Z"),
		});
		introductionRepository.getByPair.mockResolvedValue({
			id: "intro-existing",
			requestId: "request-1",
			createdByAdminId: requester.id,
			user1Id: requester.id,
			user2Id: candidate.id,
			aiIntro: "Existing AI draft",
			editedIntro: "Existing edited intro",
			user1EmailId: "email-previous",
			user2EmailId: "email-previous",
			createdAt: new Date("2026-01-01T00:00:00.000Z"),
			promptVersion: 1,
		});
		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
		});

		const result = await sendIntroduction({
			requestId: asIntroductionRequestId("request-1"),
			selectedUserId: candidate.id,
			createdByAdminId: requester.id,
			aiIntro: "AI draft",
			editedIntro:
				"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
		});

		expect(result).toEqual({
			outcome: "conflict",
			introducedAt: new Date("2026-01-02T00:00:00.000Z"),
		});
		expect(emailGateway.sendEmail).not.toHaveBeenCalled();
	});

	it("retries sending when reserve conflicts and existing intro has no email IDs", async () => {
		introductionRepository.reserve.mockResolvedValue({
			outcome: "conflict",
			introducedAt: new Date("2026-01-02T00:00:00.000Z"),
		});
		introductionRepository.getByPair.mockResolvedValue({
			id: "intro-existing",
			requestId: "request-1",
			createdByAdminId: requester.id,
			user1Id: requester.id,
			user2Id: candidate.id,
			aiIntro: "Existing AI draft",
			editedIntro: "Existing edited intro",
			user1EmailId: null,
			user2EmailId: null,
			createdAt: new Date("2026-01-01T00:00:00.000Z"),
			promptVersion: 1,
		});
		emailGateway.sendEmail.mockResolvedValue({ id: "email-retried" });

		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
		});

		const result = await sendIntroduction({
			requestId: asIntroductionRequestId("request-1"),
			selectedUserId: candidate.id,
			createdByAdminId: requester.id,
			aiIntro: "AI draft",
			editedIntro:
				"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
		});

		expect(result).toEqual({
			outcome: "sent",
			requesterName: "Requester",
			candidateName: "Candidate",
		});
		expect(introductionRepository.getByPair).toHaveBeenCalledWith({
			user1Id: requester.id,
			user2Id: candidate.id,
		});
		expect(introductionRepository.updateEmailIds).toHaveBeenCalledWith(
			expect.objectContaining({
				introductionId: "intro-existing",
				user1EmailId: "email-retried",
				user2EmailId: "email-retried",
			}),
		);
		expect(introductionRepository.updateIntroText).toHaveBeenCalledWith({
			introductionId: "intro-existing",
			aiIntro: "AI draft",
			editedIntro:
				"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
		});
	});

	it("fails fast when retry intro text update fails", async () => {
		introductionRepository.reserve.mockResolvedValue({
			outcome: "conflict",
			introducedAt: new Date("2026-01-02T00:00:00.000Z"),
		});
		introductionRepository.getByPair.mockResolvedValue({
			id: "intro-existing",
			requestId: "request-1",
			createdByAdminId: requester.id,
			user1Id: requester.id,
			user2Id: candidate.id,
			aiIntro: "Existing AI draft",
			editedIntro: "Existing edited intro",
			user1EmailId: null,
			user2EmailId: null,
			createdAt: new Date("2026-01-01T00:00:00.000Z"),
			promptVersion: 1,
		});
		introductionRepository.updateIntroText.mockRejectedValue(
			new Error("write failed"),
		);

		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
		});

		await expect(
			sendIntroduction({
				requestId: asIntroductionRequestId("request-1"),
				selectedUserId: candidate.id,
				createdByAdminId: requester.id,
				aiIntro: "AI draft",
				editedIntro:
					"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
			}),
		).rejects.toThrow("write failed");

		expect(emailGateway.sendEmail).not.toHaveBeenCalled();
	});

	it("alerts admins and returns email_failed when send fails", async () => {
		introductionRepository.reserve.mockResolvedValue({
			outcome: "created",
			introduction: {
				id: "intro-1",
				requestId: "request-1",
				createdByAdminId: requester.id,
				user1Id: requester.id,
				user2Id: candidate.id,
				aiIntro: "AI draft",
				editedIntro: "edited",
				user1EmailId: null,
				user2EmailId: null,
				createdAt: new Date("2026-01-02T00:00:00.000Z"),
				promptVersion: 1,
			},
		});
		emailGateway.sendEmail.mockRejectedValueOnce(new Error("provider down"));
		const logger = {
			debug: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
		};

		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			logger,
		});

		const result = await sendIntroduction({
			requestId: asIntroductionRequestId("request-1"),
			selectedUserId: candidate.id,
			createdByAdminId: requester.id,
			aiIntro: "AI draft",
			editedIntro:
				"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
		});

		expect(result).toEqual({
			outcome: "email_failed",
			requesterName: "Requester",
			candidateName: "Candidate",
		});
		expect(notificationGateway.sendAdminAlert).toHaveBeenCalled();
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "introductions.send.email_failed",
				error: "provider down",
				details: {
					requesterId: requester.id,
					candidateId: candidate.id,
				},
			}),
		);
	});

	it("skips WhatsApp notifications when email fails", async () => {
		introductionRepository.reserve.mockResolvedValue({
			outcome: "created",
			introduction: {
				id: "intro-1",
				requestId: "request-1",
				createdByAdminId: requester.id,
				user1Id: requester.id,
				user2Id: candidate.id,
				aiIntro: "AI draft",
				editedIntro: "edited",
				user1EmailId: null,
				user2EmailId: null,
				createdAt: new Date("2026-01-02T00:00:00.000Z"),
				promptVersion: 1,
			},
		});
		emailGateway.sendEmail.mockRejectedValueOnce(new Error("provider down"));
		const whatsAppMessenger = {
			sendMessageWithRetry: vi.fn().mockResolvedValue(undefined),
		};

		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			whatsAppMessenger,
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
		});

		await sendIntroduction({
			requestId: asIntroductionRequestId("request-1"),
			selectedUserId: candidate.id,
			createdByAdminId: requester.id,
			aiIntro: "AI draft",
			editedIntro:
				"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
		});

		expect(whatsAppMessenger.sendMessageWithRetry).not.toHaveBeenCalled();
	});

	it("sends WhatsApp to both recipients when email succeeds", async () => {
		introductionRepository.reserve.mockResolvedValue({
			outcome: "created",
			introduction: {
				id: "intro-1",
				requestId: "request-1",
				createdByAdminId: requester.id,
				user1Id: requester.id,
				user2Id: candidate.id,
				aiIntro: "AI draft",
				editedIntro: "edited",
				user1EmailId: null,
				user2EmailId: null,
				createdAt: new Date("2026-01-02T00:00:00.000Z"),
				promptVersion: 1,
			},
		});
		emailGateway.sendEmail.mockResolvedValue({ id: "email-1" });
		const whatsAppMessenger = {
			sendMessageWithRetry: vi.fn().mockResolvedValue(undefined),
		};

		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			whatsAppMessenger,
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
		});

		await sendIntroduction({
			requestId: asIntroductionRequestId("request-1"),
			selectedUserId: candidate.id,
			createdByAdminId: requester.id,
			aiIntro: "AI draft",
			editedIntro:
				"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
		});

		expect(whatsAppMessenger.sendMessageWithRetry).toHaveBeenCalledTimes(2);
		expect(whatsAppMessenger.sendMessageWithRetry).toHaveBeenCalledWith({
			to: requester.phone,
			response: "Check your email for your new introduction.",
		});
		expect(whatsAppMessenger.sendMessageWithRetry).toHaveBeenCalledWith({
			to: candidate.phone,
			response: "Check your email for your new introduction.",
		});
	});

	it("returns sent outcome on successful happy path", async () => {
		introductionRepository.reserve.mockResolvedValue({
			outcome: "created",
			introduction: {
				id: "intro-1",
				requestId: "request-1",
				createdByAdminId: requester.id,
				user1Id: requester.id,
				user2Id: candidate.id,
				aiIntro: "AI draft",
				editedIntro: "edited",
				user1EmailId: null,
				user2EmailId: null,
				createdAt: new Date("2026-01-02T00:00:00.000Z"),
				promptVersion: 1,
			},
		});
		emailGateway.sendEmail.mockResolvedValue({ id: "email-ok" });

		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
		});

		const result = await sendIntroduction({
			requestId: asIntroductionRequestId("request-1"),
			selectedUserId: candidate.id,
			createdByAdminId: requester.id,
			aiIntro: "AI draft",
			editedIntro:
				"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
		});

		expect(result).toEqual({
			outcome: "sent",
			requesterName: "Requester",
			candidateName: "Candidate",
		});
		expect(notificationGateway.sendAdminAlert).not.toHaveBeenCalled();
	});

	it("sends a single email to both recipients", async () => {
		introductionRepository.reserve.mockResolvedValue({
			outcome: "created",
			introduction: {
				id: "intro-1",
				requestId: "request-1",
				createdByAdminId: requester.id,
				user1Id: requester.id,
				user2Id: candidate.id,
				aiIntro: "AI draft",
				editedIntro: "edited",
				user1EmailId: null,
				user2EmailId: null,
				createdAt: new Date("2026-01-02T00:00:00.000Z"),
				promptVersion: 1,
			},
		});
		emailGateway.sendEmail.mockResolvedValue({ id: "email-ok" });

		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
		});

		await sendIntroduction({
			requestId: asIntroductionRequestId("request-1"),
			selectedUserId: candidate.id,
			createdByAdminId: requester.id,
			aiIntro: "AI draft",
			editedIntro:
				"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
		});

		expect(emailGateway.sendEmail).toHaveBeenCalledTimes(1);
		expect(emailGateway.sendEmail).toHaveBeenCalledWith(
			expect.objectContaining({
				to: [requester.email, candidate.email],
				replyTo: [requester.email, candidate.email],
				subject: "Requester \u2194 Candidate",
			}),
		);
	});

	it("throws IntroductionRequestNotFoundError when request does not exist", async () => {
		introductionRequestRepository.getDetail.mockResolvedValue(null);

		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
		});

		await expect(
			sendIntroduction({
				requestId: asIntroductionRequestId("request-1"),
				selectedUserId: candidate.id,
				createdByAdminId: requester.id,
				aiIntro: "AI draft",
				editedIntro:
					"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
			}),
		).rejects.toBeInstanceOf(IntroductionRequestNotFoundError);
	});

	it("throws IntroductionCandidateNotFoundError when candidate does not exist", async () => {
		introductionCandidateRepository.getById.mockResolvedValue(null);

		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
		});

		await expect(
			sendIntroduction({
				requestId: asIntroductionRequestId("request-1"),
				selectedUserId: candidate.id,
				createdByAdminId: requester.id,
				aiIntro: "AI draft",
				editedIntro:
					"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
			}),
		).rejects.toBeInstanceOf(IntroductionCandidateNotFoundError);
	});

	it("throws IntroductionInvalidPairError when candidate is the requester", async () => {
		introductionCandidateRepository.getById.mockResolvedValue(requester);

		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
		});

		await expect(
			sendIntroduction({
				requestId: asIntroductionRequestId("request-1"),
				selectedUserId: requester.id,
				createdByAdminId: requester.id,
				aiIntro: "AI draft",
				editedIntro:
					"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
			}),
		).rejects.toBeInstanceOf(IntroductionInvalidPairError);
	});

	it("uses edited intro as AI intro when aiIntro is empty", async () => {
		const editedIntro =
			"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.";
		introductionRepository.reserve.mockResolvedValue({
			outcome: "created",
			introduction: {
				id: "intro-1",
				requestId: "request-1",
				createdByAdminId: requester.id,
				user1Id: requester.id,
				user2Id: candidate.id,
				aiIntro: editedIntro,
				editedIntro,
				user1EmailId: null,
				user2EmailId: null,
				createdAt: new Date("2026-01-02T00:00:00.000Z"),
				promptVersion: 1,
			},
		});
		emailGateway.sendEmail.mockResolvedValue({ id: "email-ok" });

		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
		});

		await sendIntroduction({
			requestId: asIntroductionRequestId("request-1"),
			selectedUserId: candidate.id,
			createdByAdminId: requester.id,
			aiIntro: "",
			editedIntro,
		});

		expect(introductionRepository.reserve).toHaveBeenCalledWith(
			expect.objectContaining({
				aiIntro: editedIntro,
				editedIntro,
			}),
		);
	});

	it("persists single email ID for both user1 and user2", async () => {
		introductionRepository.reserve.mockResolvedValue({
			outcome: "created",
			introduction: {
				id: "intro-1",
				requestId: "request-1",
				createdByAdminId: requester.id,
				user1Id: requester.id,
				user2Id: candidate.id,
				aiIntro: "AI draft",
				editedIntro: "edited",
				user1EmailId: null,
				user2EmailId: null,
				createdAt: new Date("2026-01-02T00:00:00.000Z"),
				promptVersion: 1,
			},
		});
		emailGateway.sendEmail.mockResolvedValue({ id: "shared-email-id" });

		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
		});

		await sendIntroduction({
			requestId: asIntroductionRequestId("request-1"),
			selectedUserId: candidate.id,
			createdByAdminId: requester.id,
			aiIntro: "AI draft",
			editedIntro:
				"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
		});

		expect(introductionRepository.updateEmailIds).toHaveBeenCalledWith(
			expect.objectContaining({
				user1EmailId: "shared-email-id",
				user2EmailId: "shared-email-id",
			}),
		);
	});

	it("logs warning when WhatsApp notification fails", async () => {
		introductionRepository.reserve.mockResolvedValue({
			outcome: "created",
			introduction: {
				id: "intro-1",
				requestId: "request-1",
				createdByAdminId: requester.id,
				user1Id: requester.id,
				user2Id: candidate.id,
				aiIntro: "AI draft",
				editedIntro: "edited",
				user1EmailId: null,
				user2EmailId: null,
				createdAt: new Date("2026-01-02T00:00:00.000Z"),
				promptVersion: 1,
			},
		});
		emailGateway.sendEmail.mockResolvedValue({ id: "email-ok" });
		const logger = {
			debug: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
		};
		const whatsAppMessenger = {
			sendMessageWithRetry: vi
				.fn()
				.mockRejectedValue(new Error("WhatsApp down")),
		};

		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			whatsAppMessenger,
			logger,
		});

		const result = await sendIntroduction({
			requestId: asIntroductionRequestId("request-1"),
			selectedUserId: candidate.id,
			createdByAdminId: requester.id,
			aiIntro: "AI draft",
			editedIntro:
				"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
		});

		expect(result.outcome).toBe("sent");
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "introductions.send.whatsapp_notification_failed",
			}),
		);
	});

	it("skips WhatsApp when no messenger is provided", async () => {
		introductionRepository.reserve.mockResolvedValue({
			outcome: "created",
			introduction: {
				id: "intro-1",
				requestId: "request-1",
				createdByAdminId: requester.id,
				user1Id: requester.id,
				user2Id: candidate.id,
				aiIntro: "AI draft",
				editedIntro: "edited",
				user1EmailId: null,
				user2EmailId: null,
				createdAt: new Date("2026-01-02T00:00:00.000Z"),
				promptVersion: 1,
			},
		});
		emailGateway.sendEmail.mockResolvedValue({ id: "email-ok" });

		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
		});

		const result = await sendIntroduction({
			requestId: asIntroductionRequestId("request-1"),
			selectedUserId: candidate.id,
			createdByAdminId: requester.id,
			aiIntro: "AI draft",
			editedIntro:
				"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
		});

		expect(result.outcome).toBe("sent");
	});

	it("orders canonical pair with lower ID first for reserve", async () => {
		const higherIdRequester = buildUser({
			id: "ffffffff-ffff-ffff-ffff-ffffffffffff",
			name: "Higher ID Requester",
			email: "higher@example.com",
			phone: "+13105550003",
		});
		introductionRequestRepository.getDetail.mockResolvedValue({
			request: {
				id: asIntroductionRequestId("request-1"),
				requesterUserId: higherIdRequester.id,
				originalMessages: [{ text: "intro", channel: "chat" }],
				structuredCriteria: {},
				notes: null,
				createdAt: new Date("2026-01-01T00:00:00.000Z"),
				updatedAt: new Date("2026-01-01T00:00:00.000Z"),
			},
			requester: higherIdRequester,
			introsMade: 0,
		});
		introductionRepository.reserve.mockResolvedValue({
			outcome: "created",
			introduction: {
				id: "intro-1",
				requestId: "request-1",
				createdByAdminId: candidate.id,
				user1Id: candidate.id,
				user2Id: higherIdRequester.id,
				aiIntro: "AI draft",
				editedIntro: "edited",
				user1EmailId: null,
				user2EmailId: null,
				createdAt: new Date("2026-01-02T00:00:00.000Z"),
				promptVersion: 1,
			},
		});
		emailGateway.sendEmail.mockResolvedValue({ id: "email-ok" });

		const sendIntroduction = createSendIntroduction({
			introductionRequestRepository,
			introductionCandidateRepository,
			introductionRepository,
			emailGateway,
			notificationGateway,
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
		});

		await sendIntroduction({
			requestId: asIntroductionRequestId("request-1"),
			selectedUserId: candidate.id,
			createdByAdminId: candidate.id,
			aiIntro: "AI draft",
			editedIntro:
				"This is a sufficiently long edited introduction message that passes the minimum character requirement for validation.",
		});

		expect(introductionRepository.reserve).toHaveBeenCalledWith(
			expect.objectContaining({
				user1Id: candidate.id,
				user2Id: higherIdRequester.id,
			}),
		);
	});
});
