import { createElement } from "react";
import type { EmailGateway } from "@/modules/email";
import { MutualIntroductionEmailTemplate } from "@/modules/email";
import type { E164PhoneNumber, UserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import type { NotificationGateway } from "@/modules/notifications";
import type { User } from "@/modules/users";
import type { WhatsAppMessenger } from "@/modules/whatsapp";
import {
	IntroductionCandidateNotFoundError,
	type IntroductionId,
	IntroductionInvalidPairError,
	IntroductionMessageTooShortError,
	type IntroductionRequestId,
	IntroductionRequestNotFoundError,
	MIN_INTRODUCTION_MESSAGE_LENGTH,
} from "../../domain";
import type { IntroductionCandidateRepository } from "../ports/introduction-candidate-repository";
import type {
	IntroductionRecord,
	IntroductionRepository,
} from "../ports/introduction-repository";
import type {
	IntroductionRequestDetail,
	IntroductionRequestRepository,
} from "../ports/introduction-request-repository";

type EmailId = Awaited<ReturnType<EmailGateway["sendEmail"]>>["id"];

export interface SendIntroductionDependencies {
	introductionRequestRepository: IntroductionRequestRepository;
	introductionCandidateRepository: IntroductionCandidateRepository;
	introductionRepository: IntroductionRepository;
	emailGateway: EmailGateway;
	notificationGateway: NotificationGateway;
	whatsAppMessenger?: WhatsAppMessenger | undefined;
	logger: Logger;
}

export interface SendIntroductionParams {
	requestId: IntroductionRequestId;
	selectedUserId: UserId;
	createdByAdminId: UserId;
	aiIntro: string;
	editedIntro: string;
}

export type SendIntroductionResult =
	| {
			outcome: "sent";
			requesterName: string;
			candidateName: string;
	  }
	| {
			outcome: "email_failed";
			requesterName: string;
			candidateName: string;
	  }
	| {
			outcome: "conflict";
			introducedAt: Date;
	  };

interface CanonicalPair {
	user1Id: UserId;
	user2Id: UserId;
}

interface ResolvedParticipants {
	detail: IntroductionRequestDetail;
	candidate: User;
	canonicalPair: CanonicalPair;
	editedMessage: string;
	aiIntro: string;
}

interface EmailOutcomeSent {
	status: "sent";
	emailId: EmailId;
}

interface EmailOutcomeFailed {
	status: "failed";
}

type EmailOutcome = EmailOutcomeSent | EmailOutcomeFailed;

interface ReadyToSendIntroduction {
	outcome: "ready";
	introductionId: IntroductionId;
}

interface ConflictingIntroduction {
	outcome: "conflict";
	introducedAt: Date;
}

type ReserveForSendResult = ReadyToSendIntroduction | ConflictingIntroduction;

function toCanonicalPair(params: {
	left: UserId;
	right: UserId;
}): CanonicalPair {
	if (params.left < params.right) {
		return { user1Id: params.left, user2Id: params.right };
	}

	return { user1Id: params.right, user2Id: params.left };
}

function ensureMessageLength(editedMessage: string): void {
	if (editedMessage.length < MIN_INTRODUCTION_MESSAGE_LENGTH) {
		throw new IntroductionMessageTooShortError(MIN_INTRODUCTION_MESSAGE_LENGTH);
	}
}

async function resolveParticipants(params: {
	dependencies: SendIntroductionDependencies;
	sendParams: SendIntroductionParams;
}): Promise<ResolvedParticipants> {
	const editedMessage = params.sendParams.editedIntro.trim();
	ensureMessageLength(editedMessage);

	const detail =
		await params.dependencies.introductionRequestRepository.getDetail({
			requestId: params.sendParams.requestId,
		});
	if (!detail) {
		throw new IntroductionRequestNotFoundError();
	}

	const candidate =
		await params.dependencies.introductionCandidateRepository.getById({
			userId: params.sendParams.selectedUserId,
		});
	if (!candidate) {
		throw new IntroductionCandidateNotFoundError();
	}
	if (candidate.id === detail.request.requesterUserId) {
		throw new IntroductionInvalidPairError();
	}

	const canonicalPair = toCanonicalPair({
		left: detail.request.requesterUserId,
		right: candidate.id,
	});

	return {
		detail,
		candidate,
		canonicalPair,
		editedMessage,
		aiIntro:
			params.sendParams.aiIntro.trim().length > 0
				? params.sendParams.aiIntro
				: editedMessage,
	};
}

function reservePair(params: {
	dependencies: SendIntroductionDependencies;
	sendParams: SendIntroductionParams;
	resolved: ResolvedParticipants;
}) {
	return params.dependencies.introductionRepository.reserve({
		requestId: params.resolved.detail.request.id,
		createdByAdminId: params.sendParams.createdByAdminId,
		user1Id: params.resolved.canonicalPair.user1Id,
		user2Id: params.resolved.canonicalPair.user2Id,
		aiIntro: params.resolved.aiIntro,
		editedIntro: params.resolved.editedMessage,
		promptVersion: 1,
	});
}

function hasMissingEmailIds(introduction: IntroductionRecord): boolean {
	return (
		introduction.user1EmailId === null && introduction.user2EmailId === null
	);
}

async function reserveIntroductionForSend(params: {
	dependencies: SendIntroductionDependencies;
	sendParams: SendIntroductionParams;
	resolved: ResolvedParticipants;
}): Promise<ReserveForSendResult> {
	const reserveResult = await reservePair(params);
	if (reserveResult.outcome === "created") {
		return {
			outcome: "ready",
			introductionId: reserveResult.introduction.id,
		};
	}

	const existing = await params.dependencies.introductionRepository.getByPair({
		user1Id: params.resolved.canonicalPair.user1Id,
		user2Id: params.resolved.canonicalPair.user2Id,
	});
	if (!(existing && hasMissingEmailIds(existing))) {
		return {
			outcome: "conflict",
			introducedAt: reserveResult.introducedAt,
		};
	}

	params.dependencies.logger.info({
		event: "introductions.send.conflict_retrying_email",
		details: {
			introductionId: existing.id,
			requesterId: params.resolved.detail.requester.id,
			candidateId: params.resolved.candidate.id,
		},
	});

	// Keep retry sends aligned with the most recent admin-approved copy.
	await params.dependencies.introductionRepository.updateIntroText({
		introductionId: existing.id,
		aiIntro: params.resolved.aiIntro,
		editedIntro: params.resolved.editedMessage,
	});

	return {
		outcome: "ready",
		introductionId: existing.id,
	};
}

function buildSubject(params: {
	requesterName: string;
	candidateName: string;
}): string {
	return `${params.requesterName} \u2194 ${params.candidateName}`;
}

async function sendEmail(params: {
	dependencies: SendIntroductionDependencies;
	resolved: ResolvedParticipants;
}): Promise<EmailOutcome> {
	const requester = params.resolved.detail.requester;
	const candidate = params.resolved.candidate;
	const subject = buildSubject({
		requesterName: requester.name,
		candidateName: candidate.name,
	});

	try {
		const result = await params.dependencies.emailGateway.sendEmail({
			to: [requester.email, candidate.email],
			replyTo: [requester.email, candidate.email],
			subject,
			react: createElement(MutualIntroductionEmailTemplate, {
				body: params.resolved.editedMessage,
			}),
		});
		return { status: "sent", emailId: result.id };
	} catch (error) {
		params.dependencies.logger.error({
			event: "introductions.send.email_failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error,
			details: {
				requesterId: requester.id,
				candidateId: candidate.id,
			},
		});
		return { status: "failed" };
	}
}

async function persistEmailIds(params: {
	dependencies: SendIntroductionDependencies;
	introductionId: IntroductionId;
	emailOutcome: EmailOutcome;
}): Promise<void> {
	const emailId =
		params.emailOutcome.status === "sent"
			? params.emailOutcome.emailId
			: undefined;

	await params.dependencies.introductionRepository.updateEmailIds({
		introductionId: params.introductionId,
		user1EmailId: emailId,
		user2EmailId: emailId,
	});
}

async function notifyEmailFailure(params: {
	dependencies: SendIntroductionDependencies;
	requesterName: string;
	candidateName: string;
	emailOutcome: EmailOutcome;
}): Promise<void> {
	if (params.emailOutcome.status !== "failed") {
		return;
	}
	await params.dependencies.notificationGateway.sendAdminAlert({
		title: "Introduction email delivery issue",
		message: `Introduction reserved for ${params.requesterName} and ${params.candidateName}, but the email send failed.`,
	});
}

async function sendWhatsAppNotificationBestEffort(params: {
	messenger: WhatsAppMessenger | undefined;
	phone: E164PhoneNumber;
	logger: Logger;
}): Promise<void> {
	if (!params.messenger) {
		return;
	}

	try {
		await params.messenger.sendMessageWithRetry({
			to: params.phone,
			response: "Check your email for your new introduction.",
		});
	} catch (error) {
		params.logger.warn({
			event: "introductions.send.whatsapp_notification_failed",
			error: error instanceof Error ? error.message : String(error),
		});
	}
}

async function sendWhatsAppNotifications(params: {
	dependencies: SendIntroductionDependencies;
	requesterPhone: E164PhoneNumber;
	candidatePhone: E164PhoneNumber;
	emailOutcome: EmailOutcome;
}): Promise<void> {
	if (params.emailOutcome.status === "failed") {
		return;
	}
	await Promise.allSettled([
		sendWhatsAppNotificationBestEffort({
			messenger: params.dependencies.whatsAppMessenger,
			phone: params.requesterPhone,
			logger: params.dependencies.logger,
		}),
		sendWhatsAppNotificationBestEffort({
			messenger: params.dependencies.whatsAppMessenger,
			phone: params.candidatePhone,
			logger: params.dependencies.logger,
		}),
	]);
}

function toSendResult(params: {
	requesterName: string;
	candidateName: string;
	emailOutcome: EmailOutcome;
}): SendIntroductionResult {
	if (params.emailOutcome.status === "failed") {
		return {
			outcome: "email_failed",
			requesterName: params.requesterName,
			candidateName: params.candidateName,
		};
	}

	return {
		outcome: "sent",
		requesterName: params.requesterName,
		candidateName: params.candidateName,
	};
}

export function createSendIntroduction(
	dependencies: SendIntroductionDependencies,
) {
	return async function sendIntroduction(
		params: SendIntroductionParams,
	): Promise<SendIntroductionResult> {
		const resolved = await resolveParticipants({
			dependencies,
			sendParams: params,
		});

		const reserveForSendResult = await reserveIntroductionForSend({
			dependencies,
			sendParams: params,
			resolved,
		});
		if (reserveForSendResult.outcome === "conflict") {
			return {
				outcome: "conflict",
				introducedAt: reserveForSendResult.introducedAt,
			};
		}

		const emailOutcome = await sendEmail({
			dependencies,
			resolved,
		});
		await persistEmailIds({
			dependencies,
			introductionId: reserveForSendResult.introductionId,
			emailOutcome,
		});
		await notifyEmailFailure({
			dependencies,
			requesterName: resolved.detail.requester.name,
			candidateName: resolved.candidate.name,
			emailOutcome,
		});
		await sendWhatsAppNotifications({
			dependencies,
			requesterPhone: resolved.detail.requester.phone,
			candidatePhone: resolved.candidate.phone,
			emailOutcome,
		});

		return toSendResult({
			requesterName: resolved.detail.requester.name,
			candidateName: resolved.candidate.name,
			emailOutcome,
		});
	};
}
