import type { E164PhoneNumber } from "@/modules/kernel/domain";

export interface SendMembershipMessageParams {
	to: E164PhoneNumber;
	response: string;
}

export interface MembershipMessenger {
	sendMessage: (params: SendMembershipMessageParams) => Promise<void>;
	getErrorMetadata: (error: unknown) => Record<string, unknown> | undefined;
}
