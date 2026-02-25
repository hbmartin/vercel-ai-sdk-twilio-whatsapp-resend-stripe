import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { EmailStatusSummary } from "../../domain";
import { EMAIL_STATUSES } from "../../domain";
import type { EmailStatusRepository } from "../ports/email-status-repository";

export type { EmailStatusSummary } from "../../domain";

export function createGetEmailStatusSummaryUseCase(deps: {
	emailStatusRepository: EmailStatusRepository;
	clock: Clock;
}) {
	return async (): Promise<EmailStatusSummary> => {
		const since = new Date(deps.clock.now().getTime() - 24 * 60 * 60 * 1000);
		const counts = await deps.emailStatusRepository.countByStatus({ since });
		return Object.fromEntries(
			EMAIL_STATUSES.map((status) => [status, counts[status] ?? 0]),
		) as EmailStatusSummary;
	};
}
