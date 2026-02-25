import type { UserId } from "@/modules/kernel/domain";

export type InterceptResult =
	| { intercepted: true; responseText: string }
	| { intercepted: false };

export interface InboundMessageInterceptor {
	tryIntercept: (params: {
		userId: UserId;
		messageBody: string;
	}) => Promise<InterceptResult>;
}
