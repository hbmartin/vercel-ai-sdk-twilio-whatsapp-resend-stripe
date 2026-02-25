import type Stripe from "stripe";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { Logger } from "@/modules/kernel/observability";

export interface StripeOperationContext {
	stripe: Stripe;
	logger: Logger;
	clock: Clock;
}
