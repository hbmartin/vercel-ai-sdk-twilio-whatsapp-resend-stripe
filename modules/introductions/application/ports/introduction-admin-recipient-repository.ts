import type { NormalizedEmail } from "@/modules/kernel";
import type { UserId } from "@/modules/kernel/domain";

export interface IntroductionAdminRecipient {
	userId: UserId;
	email: NormalizedEmail;
}

export interface IntroductionAdminRecipientRepository {
	listRecipients: () => Promise<IntroductionAdminRecipient[]>;
}
