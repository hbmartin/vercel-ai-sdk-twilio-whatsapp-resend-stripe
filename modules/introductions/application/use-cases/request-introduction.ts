import { createElement } from "react";
import type { EmailGateway } from "@/modules/email";
import { IntroRequestAdminNotificationEmailTemplate } from "@/modules/email";
import type { NormalizedEmail } from "@/modules/kernel";
import type { UserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import type {
	IntroductionOriginalMessage,
	IntroductionRequestId,
	IntroductionStructuredCriteria,
} from "../../domain";
import type { IntroductionAdminRecipientRepository } from "../ports/introduction-admin-recipient-repository";
import type { IntroductionCandidateRepository } from "../ports/introduction-candidate-repository";
import type { IntroductionRequestRepository } from "../ports/introduction-request-repository";

export interface RequestIntroductionDependencies {
	introductionRequestRepository: IntroductionRequestRepository;
	introductionAdminRecipientRepository: IntroductionAdminRecipientRepository;
	introductionCandidateRepository: IntroductionCandidateRepository;
	emailGateway: EmailGateway;
	logger: Logger;
	maxOpenRequests: number;
	resolveAdminRequestUrl: (requestId: IntroductionRequestId) => string;
}

export interface RequestIntroductionParams {
	requesterUserId: UserId;
	originalMessages: IntroductionOriginalMessage[];
	structuredCriteria: IntroductionStructuredCriteria;
	notes?: string | undefined;
}

export type RequestIntroductionResult =
	| {
			outcome: "submitted";
			requestId: string;
	  }
	| {
			outcome: "limit_reached";
			limit: number;
	  };

function getRawMessage(messages: IntroductionOriginalMessage[]): string {
	return messages.map((message) => message.text).join("\n\n");
}

function getRequesterKeyAttributes(profile: Record<string, unknown>): string[] {
	return Object.entries(profile)
		.slice(0, 6)
		.map(([key, value]) => `${key}: ${String(value)}`);
}

interface NotifyAdminsParams {
	requestId: IntroductionRequestId;
	requesterName: string;
	requesterEmail: string;
	recipients: { email: NormalizedEmail }[];
	originalMessages: IntroductionOriginalMessage[];
	structuredCriteria: IntroductionStructuredCriteria;
	requesterProfile: Record<string, unknown>;
}

async function notifyAdmins(
	dependencies: Pick<
		RequestIntroductionDependencies,
		"emailGateway" | "resolveAdminRequestUrl" | "logger"
	>,
	params: NotifyAdminsParams,
): Promise<void> {
	const requestUrl = dependencies.resolveAdminRequestUrl(params.requestId);
	const rawMessage = getRawMessage(params.originalMessages);
	const keyAttributes = getRequesterKeyAttributes(params.requesterProfile);

	const results = await Promise.allSettled(
		params.recipients.map((recipient) =>
			dependencies.emailGateway.sendEmail({
				to: recipient.email,
				subject: `New Introduction Request from ${params.requesterName}`,
				react: createElement(IntroRequestAdminNotificationEmailTemplate, {
					requesterName: params.requesterName,
					requesterEmail: params.requesterEmail,
					rawMessage,
					structuredData: params.structuredCriteria,
					keyAttributes,
					requestUrl,
				}),
			}),
		),
	);

	for (const [index, result] of results.entries()) {
		if (result.status === "rejected") {
			const recipient = params.recipients[index];
			dependencies.logger.error({
				event: "introductions.admin_notification.failed",
				details: {
					requestId: params.requestId,
					requesterName: params.requesterName,
					requesterEmail: params.requesterEmail,
					...(recipient && { recipientEmail: recipient.email }),
					error: String(result.reason),
				},
			});
		}
	}
}

export function createRequestIntroduction(
	dependencies: RequestIntroductionDependencies,
) {
	return async function requestIntroduction(
		params: RequestIntroductionParams,
	): Promise<RequestIntroductionResult> {
		// Non-atomic check-then-insert: concurrent calls could exceed the limit by one.
		// Acceptable since this is UI-triggered with low concurrency risk.
		const openRequests =
			await dependencies.introductionRequestRepository.countOpenRequestsByRequester(
				{
					requesterUserId: params.requesterUserId,
				},
			);

		if (openRequests >= dependencies.maxOpenRequests) {
			return {
				outcome: "limit_reached",
				limit: dependencies.maxOpenRequests,
			};
		}

		const request = await dependencies.introductionRequestRepository.create({
			requesterUserId: params.requesterUserId,
			originalMessages: params.originalMessages,
			structuredCriteria: params.structuredCriteria,
			...(params.notes ? { notes: params.notes } : {}),
		});

		const requester =
			await dependencies.introductionCandidateRepository.getById({
				userId: params.requesterUserId,
			});
		const recipients =
			await dependencies.introductionAdminRecipientRepository.listRecipients();

		if (recipients.length > 0) {
			await notifyAdmins(dependencies, {
				requestId: request.id,
				requesterName: requester?.name ?? "Unknown user",
				requesterEmail: requester?.email ?? "",
				recipients,
				originalMessages: params.originalMessages,
				structuredCriteria: params.structuredCriteria,
				requesterProfile: requester?.onboardingProfile?.profile ?? {},
			});
		}

		dependencies.logger.info({
			event: "introductions.request.submitted",
			details: {
				requestId: request.id,
				requesterUserId: params.requesterUserId,
			},
		});

		return {
			outcome: "submitted",
			requestId: request.id,
		};
	};
}
