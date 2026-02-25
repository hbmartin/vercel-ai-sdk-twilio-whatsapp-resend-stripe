import type { ReactElement } from "react";
import { asEmailId } from "@/modules/email";
import type {
	EmailGateway,
	SendEmailParams,
	SendEmailResult,
} from "@/modules/email/application/ports/email-gateway";
import type { NormalizedEmail } from "@/modules/kernel";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { Logger } from "@/modules/kernel/observability";

export interface EmailPreview {
	to: readonly NormalizedEmail[];
	subject: string;
	react: ReactElement;
	previewId: string;
	capturedAt: Date;
}

export interface PreviewEmailGateway extends EmailGateway {
	getLastPreview: () => EmailPreview | undefined;
}

export interface PreviewEmailGatewayDependencies {
	logger: Logger;
	clock: Clock;
}

function normalizeToArray(
	to: NormalizedEmail | readonly NormalizedEmail[],
): readonly NormalizedEmail[] {
	return typeof to === "string" ? [to] : to;
}

export function createPreviewEmailGateway(
	deps: PreviewEmailGatewayDependencies,
): PreviewEmailGateway {
	let lastPreview: EmailPreview | undefined;
	let previewCounter = 0;

	function nextPreviewId(): string {
		previewCounter += 1;
		return `preview_${previewCounter}`;
	}

	return {
		sendEmail(params: SendEmailParams): Promise<SendEmailResult> {
			const previewId = nextPreviewId();
			lastPreview = {
				to: normalizeToArray(params.to),
				subject: params.subject,
				react: params.react,
				previewId,
				capturedAt: deps.clock.now(),
			};

			deps.logger.info({
				event: "demo.email.preview_captured",
				details: {
					previewId,
					subject: params.subject,
					recipientCount: lastPreview.to.length,
				},
			});

			return Promise.resolve({ id: asEmailId(previewId) });
		},

		getLastPreview() {
			return lastPreview;
		},
	};
}
