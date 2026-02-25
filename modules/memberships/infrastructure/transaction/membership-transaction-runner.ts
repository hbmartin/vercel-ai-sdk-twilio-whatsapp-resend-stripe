import type { DbClient } from "@/modules/kernel/infrastructure/db/types";
import type { UserRepository } from "@/modules/users";
import type { InviteRepository } from "../../application/ports/invite-repository";
import type {
	MembershipTransactionContext,
	MembershipTransactionRunner,
} from "../../application/ports/membership-transaction-runner";
import type { SubscriptionRepository } from "../../application/ports/subscription-repository";

export interface MembershipTransactionRunnerDependencies {
	db: DbClient;
	createInviteRepository: (params: { db: DbClient }) => InviteRepository;
	createSubscriptionRepository: (params: {
		db: DbClient;
	}) => SubscriptionRepository;
	createUserRepository: (params: { db: DbClient }) => UserRepository;
}

export function createMembershipTransactionRunner(
	dependencies: MembershipTransactionRunnerDependencies,
): MembershipTransactionRunner {
	const {
		db,
		createInviteRepository,
		createSubscriptionRepository,
		createUserRepository,
	} = dependencies;

	return {
		run<T>(
			fn: (context: MembershipTransactionContext) => Promise<T>,
		): Promise<T> {
			return db.transaction((tx) => {
				const context: MembershipTransactionContext = {
					inviteRepository: createInviteRepository({ db: tx }),
					subscriptionRepository: createSubscriptionRepository({ db: tx }),
					userRepository: createUserRepository({ db: tx }),
				};
				return fn(context);
			});
		},
	};
}
