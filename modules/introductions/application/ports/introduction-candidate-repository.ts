import type { NormalizedEmail } from "@/modules/kernel";
import type { UserId } from "@/modules/kernel/domain";
import type { User } from "@/modules/users";

export interface IntroductionCandidateRepository {
	searchInternalByName: (params: {
		query: string;
		limit: number;
		excludeUserId: UserId;
	}) => Promise<User[]>;
	listByEmails: (params: { emails: NormalizedEmail[] }) => Promise<User[]>;
	getById: (params: { userId: UserId }) => Promise<User | null>;
}
