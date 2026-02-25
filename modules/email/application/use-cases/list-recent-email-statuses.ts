import type { EmailStatusRecord } from "../../domain";
import type {
	EmailStatusRepository,
	ListRecentEmailStatusesParams,
} from "../ports/email-status-repository";

export function createListRecentEmailStatusesUseCase(deps: {
	emailStatusRepository: EmailStatusRepository;
}) {
	return (
		params: ListRecentEmailStatusesParams,
	): Promise<EmailStatusRecord[]> =>
		deps.emailStatusRepository.listRecent(params);
}
