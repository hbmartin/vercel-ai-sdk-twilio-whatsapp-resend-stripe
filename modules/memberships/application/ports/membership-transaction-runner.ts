import type { UserRepository } from "@/modules/users";
import type { InviteRepository } from "./invite-repository";
import type { SubscriptionRepository } from "./subscription-repository";

export interface MembershipTransactionContext {
	inviteRepository: InviteRepository;
	subscriptionRepository: SubscriptionRepository;
	userRepository: UserRepository;
}

export interface MembershipTransactionRunner {
	run<T>(fn: (context: MembershipTransactionContext) => Promise<T>): Promise<T>;
}
