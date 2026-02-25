import type { Clock } from "@/modules/kernel/application/ports/clock";
import {
	DEFAULT_CHECKOUT_SESSION_EXPIRY_HOURS,
	MAX_CHECKOUT_SESSION_EXPIRY_HOURS,
	MIN_CHECKOUT_SESSION_EXPIRY_HOURS,
} from "../../../config/defaults";

export function resolveCheckoutSessionExpiresInHours(hours?: number): number {
	if (hours === undefined || !Number.isFinite(hours)) {
		return DEFAULT_CHECKOUT_SESSION_EXPIRY_HOURS;
	}
	const normalized = Math.floor(hours);
	return Math.min(
		MAX_CHECKOUT_SESSION_EXPIRY_HOURS,
		Math.max(MIN_CHECKOUT_SESSION_EXPIRY_HOURS, normalized),
	);
}

export function computeExpiresAtUnixSeconds(params: {
	clock: Clock;
	checkoutSessionExpiresInHours: number;
}): number {
	const nowSeconds = Math.floor(params.clock.now().getTime() / 1000);
	return nowSeconds + params.checkoutSessionExpiresInHours * 60 * 60;
}
