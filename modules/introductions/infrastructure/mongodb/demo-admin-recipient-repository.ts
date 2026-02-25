import type { IntroductionAdminRecipientRepository } from "@/modules/introductions/application/ports/introduction-admin-recipient-repository";

export function createDemoAdminRecipientRepository(): IntroductionAdminRecipientRepository {
	return {
		async listRecipients() {
			return [];
		},
	};
}
